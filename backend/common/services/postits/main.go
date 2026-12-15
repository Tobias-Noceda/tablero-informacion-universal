package postits

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"maps"
	"strings"
	"time"

	"github.com/Secreto31126/tesis/common/infrastructure"
	"github.com/Secreto31126/tesis/common/models"
	"github.com/google/uuid"
	"golang.org/x/sync/singleflight"
)

var (
	// ErrSystemSecretMissing is deliberately vague: which platform credential a
	// card needs is not the user's business, so the name only goes to the log.
	ErrSystemSecretMissing   = errors.New("This card is temporarily unavailable")
	ErrCredentialUnavailable = errors.New("This card's credentials are no longer available")
	// ErrNotAMember reads like a missing resource on purpose: to a stranger,
	// a board and its cards do not exist.
	ErrNotAMember       = errors.New("Not found")
	ErrInvalidBinding   = errors.New("Binding aliases must match [A-Z][A-Z0-9_]*")
	ErrUnknownWellKnown = errors.New("Well Known post-it not found")
	ErrInvalidCardStyle = models.ErrInvalidCardStyle
	ErrInvalidRate      = fmt.Errorf("Rate must be at least %d seconds", MIN_RATE)
	ErrRateLimited      = infrastructure.ErrRateLimited
)

// MIN_RATE is the shortest refresh rate, in seconds, a card can be set to.
const MIN_RATE = 5

// A forced refresh reaches the card's API every time, so each card takes
// one every freshWindow whoever asks.
const (
	freshLimit  = 1
	freshWindow = 10 * time.Second
)

type PostItsService struct {
	db      infrastructure.Database
	cache   infrastructure.Cache
	exec    infrastructure.Executer
	secrets infrastructure.SecretResolver
	access  infrastructure.Access
	// The well-known catalogue; tombstoned definitions are still read so the
	// cards made from them keep their platform credentials.
	wellKnowns infrastructure.WellKnownReader
	// The card types users define; nil leaves only the catalogue.
	templates PostitTemplates
	// What the plan of a board's payer allows: how many cards, how long a
	// result is cached at least, whether a refresh may skip the cache.
	plans   infrastructure.Entitlements
	limiter infrastructure.RateLimiter
	// Runs of a card that missed the cache, shared by whoever asks for the
	// same card while one is under way.
	flights singleflight.Group
}

// PostitTemplates answers which user-defined card type a new card on a
// board may be made from.
type PostitTemplates interface {
	// Usable is the definition a new card on boardID is made from, if the
	// principal may use it there. Whether they may edit the board is the
	// post-its service's call.
	Usable(principal models.Principal, board uuid.UUID, key string) (*models.WellKnown, error)
}

func New(db infrastructure.Database, cache infrastructure.Cache, run infrastructure.Executer, secrets infrastructure.SecretResolver, access infrastructure.Access, wellKnowns infrastructure.WellKnownReader, templates PostitTemplates, plans infrastructure.Entitlements, limiter infrastructure.RateLimiter) *PostItsService {
	return &PostItsService{
		db:         db,
		cache:      cache,
		exec:       run,
		secrets:    secrets,
		access:     access,
		wellKnowns: wellKnowns,
		templates:  templates,
		plans:      plans,
		limiter:    limiter,
	}
}

func (srv *PostItsService) CreatePostIt(principal models.Principal, title *models.BoardPostItTitle, postIt *models.PostIts) (*models.PostIts, error) {
	if _, err := srv.require(principal, postIt.Board, models.BoardEditor); err != nil {
		return nil, err
	}

	_, release, err := srv.roomForCard(postIt.Board)
	if err != nil {
		return nil, err
	}
	defer release()

	if postIt.WellKnown != "" {
		def, err := srv.definition(principal, postIt.Board, postIt.WellKnown)
		if err != nil {
			return nil, err
		}

		wk, wk_title, err := def.Instantiate(postIt.Params)
		if err != nil {
			return nil, err
		}

		wk.Board = postIt.Board
		wk.Bindings = postIt.Bindings

		postIt = wk

		if title == nil {
			title = wk_title
		}
	} else if err := validateOneOff(postIt); err != nil {
		return nil, err
	}

	if title == nil {
		return nil, fmt.Errorf("Missing post-it title")
	}

	if err := srv.bind(principal, postIt.Board, postIt.Bindings); err != nil {
		return nil, err
	}
	postIt.RunAs = principal.ID

	entry := *title
	entry.Vars = titleVars(entry.Text, outputsOf(postIt))

	return srv.db.CreatePostIt(postIt, entry, postIt.WellKnown, models.Position{X: 750, Y: 350})
}

// roomForCard takes the board's turn for a new card and checks its plan has
// room for one more. The cards are counted on the board as it is in the turn,
// and the caller creates the card before calling release.
func (srv *PostItsService) roomForCard(boardID uuid.UUID) (*models.Board, func(), error) {
	release, err := srv.plans.Hold(models.LimitNodes, "board:"+boardID.String())
	if err != nil {
		return nil, nil, err
	}
	board, err := srv.db.FindBoard(boardID)
	if err != nil || board == nil {
		release()
		return nil, nil, ErrNotAMember
	}
	plan, err := srv.plans.ForBoard(board)
	if err == nil {
		err = plan.Admits(models.LimitNodes, len(board.PostIts), plan.Limits.NodesPerBoard)
	}
	if err != nil {
		release()
		return nil, nil, err
	}
	return board, release, nil
}

// definition is the live well-known a new card is made from: one of the
// catalogue, or a post-it template the principal may use on board.
func (srv *PostItsService) definition(principal models.Principal, board uuid.UUID, key string) (*models.WellKnown, error) {
	if models.IsPostitTemplateKey(key) {
		if srv.templates == nil {
			return nil, ErrUnknownWellKnown
		}
		def, err := srv.templates.Usable(principal, board, key)
		if err != nil {
			// Missing and not usable here read the same.
			return nil, ErrUnknownWellKnown
		}
		return def, nil
	}

	def, err := srv.wellKnowns.FindWellKnown(key)
	if errors.Is(err, infrastructure.ErrWellKnownNotFound) || (err == nil && def.Deleted) {
		return nil, ErrUnknownWellKnown
	}
	return def, err
}

// GetPostIt loads a card for anyone who may see its board. ExecutePostIt runs
// what it returns.
func (srv *PostItsService) GetPostIt(principal models.Principal, id uuid.UUID) (*models.PostIts, error) {
	return srv.load(principal, id, models.BoardViewer)
}

// load finds a card on whose board the principal holds at least min.
func (srv *PostItsService) load(principal models.Principal, id uuid.UUID, min models.BoardRole) (*models.PostIts, error) {
	postit, err := srv.db.FindPostIt(id)
	if err != nil || postit == nil {
		return nil, ErrNotAMember
	}

	if _, err := srv.require(principal, postit.Board, min); err != nil {
		return nil, err
	}

	return postit, nil
}

func (srv *PostItsService) UpdatePostIt(principal models.Principal, id uuid.UUID, set map[string]any) error {
	if len(set) == 0 {
		return nil
	}

	postit, err := srv.load(principal, id, models.BoardEditor)
	if err != nil {
		return err
	}

	// 0 stays legal on a card that fetches nothing (a note, a picture):
	// that is the rate those are created with.
	if rate, ok := set["rate"].(int); ok && rate < MIN_RATE && (rate != 0 || postit.Resource != nil) {
		return ErrInvalidRate
	}

	if err := applyOneOff(postit, set); err != nil {
		return err
	}
	if params, ok := set["params"].(map[string]string); ok {
		if err := srv.checkParams(postit, params); err != nil {
			return err
		}
	}

	if touchesCredentials(set) {
		bindings := postit.Bindings
		if edited, ok := set["bindings"].(map[string]models.SecretRef); ok {
			bindings = edited
		}
		if err := srv.bind(principal, postit.Board, bindings); err != nil {
			return err
		}
		set["runas"] = principal.ID
	}

	if err := srv.db.UpdatePostIt(id, set); err != nil {
		return err
	}
	if err := srv.cache.DropPostItResult(id); err != nil {
		return err
	}
	// After the drop, or a client told to run the card again could read the
	// old result back. Missing it only delays the others until their next
	// refresh, so the saved settings stand.
	if err := srv.db.BumpPostIt(postit.Board, id); err != nil {
		log.Printf("post-it %s: telling the board about new settings failed: %v", id, err)
	}
	return nil
}

// checkParams refuses edited values the card's type would not take (a date
// that is not one), as creating the card does. Only the catalogue's types are
// looked up: a card made from a post-it template was checked when it was made.
func (srv *PostItsService) checkParams(postit *models.PostIts, params map[string]string) error {
	if postit.WellKnown == "" {
		return nil
	}
	def, err := srv.wellKnowns.FindWellKnown(postit.WellKnown)
	if errors.Is(err, infrastructure.ErrWellKnownNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	for _, p := range def.Parameters {
		if value, ok := params[p.Key]; ok {
			if err := p.CheckValue(value); err != nil {
				return err
			}
		}
	}
	return nil
}

func touchesCredentials(set map[string]any) bool {
	_, params := set["params"]
	_, bindings := set["bindings"]

	_, request := set["request"]
	return params || bindings || request
}

// require loads a board on which the principal holds at least min.
func (srv *PostItsService) require(principal models.Principal, boardID uuid.UUID, min models.BoardRole) (*models.Board, error) {
	board, err := srv.db.FindBoard(boardID)
	if err != nil || board == nil || !srv.access.BoardRole(principal, board).AtLeast(min) {
		return nil, ErrNotAMember
	}
	return board, nil
}

// bind is the authorization event: whoever saves the card must be allowed to
// use every secret it names, right now.
func (srv *PostItsService) bind(principal models.Principal, boardID uuid.UUID, bindings map[string]models.SecretRef) error {
	refs := make([]models.SecretRef, 0, len(bindings))
	for alias, ref := range bindings {
		if !models.ValidSecretName(alias) || !ref.Scope.Valid() || !models.ValidSecretName(ref.Name) {
			return ErrInvalidBinding
		}
		refs = append(refs, ref)
	}

	return srv.secrets.CanBind(principal, boardID, refs)
}

func (srv *PostItsService) MovePostIt(principal models.Principal, id uuid.UUID, pos models.Position) error {
	postit, err := srv.load(principal, id, models.BoardEditor)
	if err != nil {
		return err
	}

	return srv.db.MovePostIt(postit.Board, postit.Id, pos)
}

// StylePostIt changes part of how a card is drawn on its board. A patch
// that changes nothing answers the style as it is.
func (srv *PostItsService) StylePostIt(principal models.Principal, id uuid.UUID, patch models.CardStylePatch) (*models.CardStyle, error) {
	postit, err := srv.load(principal, id, models.BoardEditor)
	if err != nil {
		return nil, err
	}
	patch, err = patch.Normalized()
	if err != nil {
		return nil, err
	}
	if !patch.Empty() {
		style, err := srv.db.StylePostIt(postit.Board, postit.Id, patch)
		if errors.Is(err, infrastructure.ErrPostItNotOnBoard) {
			return nil, ErrNotAMember
		}
		return style, err
	}
	board, err := srv.db.FindBoard(postit.Board)
	if err != nil || board == nil {
		return nil, ErrNotAMember
	}
	for _, entry := range board.PostIts {
		if entry.Id == postit.Id {
			return &entry.CardStyle, nil
		}
	}
	return nil, ErrNotAMember
}

func (srv *PostItsService) EditTitlePostIt(principal models.Principal, id uuid.UUID, title models.BoardPostItTitle) error {
	postit, err := srv.load(principal, id, models.BoardEditor)
	if err != nil {
		return err
	}

	title.Vars = titleVars(title.Text, outputsOf(postit))

	return srv.db.EditTitlePostIt(postit.Board, postit.Id, title)
}

func (srv *PostItsService) DeletePostIt(principal models.Principal, id uuid.UUID) ([]models.Strand, error) {
	if _, err := srv.load(principal, id, models.BoardEditor); err != nil {
		return nil, err
	}

	strands, err := srv.db.DeletePostIt(id)
	if err != nil {
		return nil, err
	}
	// The card is gone either way; a result left behind only waits to expire.
	if err := srv.cache.DropPostItResult(id); err != nil {
		log.Printf("post-it %s: dropping the cached result failed: %v", id, err)
	}
	return strands, nil
}

func secretRefs(postit *models.PostIts) []string {
	seen := make(map[string]struct{})

	note := func(value string) {
		name, found := strings.CutPrefix(value, "$")
		if found && models.ValidSecretName(name) {
			seen[name] = struct{}{}
		}
	}
	for _, source := range []map[string]string{postit.Request.Headers, postit.Request.Queries, postit.Params} {
		for _, value := range source {
			note(value)
		}
	}
	// A JSON body names credentials the same way, as whole string values. A
	// body that is not JSON was refused when the card was saved.
	if postit.Request.Body != "" {
		values, _ := models.BodyStrings(postit.Request.Body)
		for _, value := range values {
			note(value)
		}
	}

	names := make([]string, 0, len(seen))
	for name := range seen {
		names = append(names, name)
	}

	return names
}

// refsOf maps every token the card uses to where it points: an explicit
// binding, or the board's own scope by that name.
func refsOf(postit *models.PostIts) map[string]models.SecretRef {
	refs := make(map[string]models.SecretRef)
	for _, token := range secretRefs(postit) {
		if ref, bound := postit.Bindings[token]; bound {
			refs[token] = ref
			continue
		}
		refs[token] = models.SecretRef{Scope: models.BoardScope(postit.Board), Name: token}
	}
	return refs
}

func (srv *PostItsService) runsAs(postit *models.PostIts) (models.Principal, error) {
	if postit.RunAs != "" {
		return models.Principal{ID: postit.RunAs}, nil
	}

	board, err := srv.db.FindBoard(postit.Board)
	if err != nil {
		return models.Principal{}, err
	}
	return models.Principal{ID: board.Owner}, nil
}

// userParams resolves the card's tokens as whoever it runs as. A board token
// nobody stored stays verbatim; an explicit binding that cannot be honoured
// stops the card.
func (srv *PostItsService) userParams(postit *models.PostIts) (map[string]string, error) {
	refs := refsOf(postit)
	if len(refs) == 0 {
		return nil, nil
	}

	principal, err := srv.runsAs(postit)
	if err != nil {
		return nil, err
	}

	wanted := make([]models.SecretRef, 0, len(refs))
	for _, ref := range refs {
		wanted = append(wanted, ref)
	}

	resolved, err := srv.secrets.ResolveAs(principal, postit.Board, wanted)
	if errors.Is(err, infrastructure.ErrForbidden) {
		return nil, ErrCredentialUnavailable
	}
	if err != nil {
		return nil, err
	}

	values := make(map[string]string, len(resolved))
	for token, ref := range refs {
		value, found := resolved[ref]
		if _, bound := postit.Bindings[token]; bound && !found {
			return nil, ErrCredentialUnavailable
		}
		if found {
			values["$"+token] = value
		}
	}

	return values, nil
}

// systemParams resolves the platform credentials a well-known declares, keyed
// by the placeholder its template uses.
func (srv *PostItsService) systemParams(postit *models.PostIts) (map[string]string, error) {
	if postit.WellKnown == "" {
		return nil, nil
	}

	def, err := srv.wellKnowns.FindWellKnown(postit.WellKnown)
	if errors.Is(err, infrastructure.ErrWellKnownNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if len(def.SystemSecrets) == 0 {
		return nil, nil
	}

	names := make([]string, 0, len(def.SystemSecrets))
	for _, name := range def.SystemSecrets {
		names = append(names, string(name))
	}

	resolved, err := srv.secrets.Resolve(models.SystemScope, names)
	if err != nil {
		return nil, err
	}

	params := make(map[string]string, len(def.SystemSecrets))
	for placeholder, name := range def.SystemSecrets {
		value, ok := resolved["$"+string(name)]
		if !ok {
			log.Printf("well-known %s: system secret %s is not configured", postit.WellKnown, name)
			return nil, ErrSystemSecretMissing
		}
		params[placeholder] = value
	}

	return params, nil
}

func (srv *PostItsService) prepare(postit *models.PostIts) (*models.PostIts, error) {
	resolved, err := srv.userParams(postit)
	if err != nil {
		return nil, err
	}

	system, err := srv.systemParams(postit)
	if err != nil {
		return nil, err
	}

	clone := *postit
	clone.Request.Headers = maps.Clone(postit.Request.Headers)
	clone.Request.Queries = maps.Clone(postit.Request.Queries)

	clone.Params = maps.Clone(postit.Params)
	if clone.Params == nil {
		clone.Params = make(map[string]string, len(resolved))
	}

	for param, value := range clone.Params {
		if secret, ok := resolved[value]; ok {
			clone.Params[param] = secret
		}
	}

	maps.Copy(clone.Params, resolved)
	// Last, so nothing the user can edit shadows a platform credential.
	maps.Copy(clone.Params, system)

	return &clone, nil
}

// limits is what the plan of whoever pays for the card's board allows.
func (srv *PostItsService) limits(postit *models.PostIts) (models.Entitlement, error) {
	board, err := srv.db.FindBoard(postit.Board)
	if err != nil || board == nil {
		return models.Entitlement{}, ErrNotAMember
	}
	return srv.plans.ForBoard(board)
}

// ExecutePostIt answers the cached result while there is one, and runs the
// card otherwise. Only a miss looks up the board's plan. Requests that miss
// while the same card is already running wait for that run instead of
// asking its API again; a failed run is shared but not kept. The sharing is
// per process: separate instances can still each run the card once.
func (srv *PostItsService) ExecutePostIt(postit *models.PostIts) (*infrastructure.CardResult, error) {
	cached, err := srv.cache.FindPostItResult(postit.Id)
	if err == nil {
		return cached, nil
	}

	key, ok := flightKey(postit)
	if !ok {
		return srv.execute(postit)
	}
	result, err, _ := srv.flights.Do(key, func() (any, error) {
		return srv.execute(postit)
	})
	if err != nil {
		return nil, err
	}
	return result.(*infrastructure.CardResult), nil
}

// flightKey is the card as it is set up now: a request that loaded it after
// an edit does not join a run of the settings it no longer has.
func flightKey(postit *models.PostIts) (string, bool) {
	settings, err := json.Marshal(postit)
	if err != nil {
		return "", false
	}
	sum := sha256.Sum256(settings)
	return postit.Id.String() + ":" + hex.EncodeToString(sum[:]), true
}

// RefreshPostIt runs the card without looking at the cache, and caches
// the new result for the next readers. Only a plan with forced refresh may,
// and each card takes one every freshWindow.
func (srv *PostItsService) RefreshPostIt(postit *models.PostIts) (*infrastructure.CardResult, error) {
	plan, err := srv.limits(postit)
	if err != nil {
		return nil, err
	}
	if !plan.Limits.ForceRefresh {
		return nil, plan.Refuse(models.LimitForceRefresh, 0)
	}

	allowed, err := srv.limiter.Allow("fresh:"+postit.Id.String(), freshLimit, freshWindow)
	if err != nil {
		return nil, err
	}
	if !allowed {
		return nil, ErrRateLimited
	}

	return srv.run(postit, plan.Limits)
}

func (srv *PostItsService) execute(postit *models.PostIts) (*infrastructure.CardResult, error) {
	if postit.Resource == nil {
		return srv.run(postit, models.Limits{})
	}

	plan, err := srv.limits(postit)
	if err != nil {
		return nil, err
	}
	return srv.run(postit, plan.Limits)
}

// lifetime is how many seconds a card's result stands: its rate, or the
// plan's MinRate if that is longer and the card fetches a resource, so neither
// this service nor the API behind it is asked more often than that.
func lifetime(postit *models.PostIts, plan models.Limits) int {
	if postit.Resource == nil {
		return postit.Rate
	}
	return max(postit.Rate, plan.MinRate)
}

func (srv *PostItsService) run(postit *models.PostIts, plan models.Limits) (*infrastructure.CardResult, error) {
	var err error
	prepared := postit
	if postit.Resource != nil {
		prepared, err = srv.prepare(postit)
		if err != nil {
			return nil, err
		}
	}

	data, err := srv.exec.Execute(prepared)
	if err != nil {
		return nil, err
	}

	result := &infrastructure.CardResult{Data: data, FetchedAt: time.Now(), Lifetime: lifetime(postit, plan)}
	go func() {
		if err := srv.cache.AddPostItResult(postit.Id, result); err != nil {
			log.Printf("post-it %s: caching result failed: %v", postit.Id, err)
		}
	}()

	return result, nil
}
