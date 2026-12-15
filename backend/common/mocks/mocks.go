package mocks

import (
	"errors"
	"fmt"
	"slices"
	"sync"
	"time"

	"github.com/Secreto31126/tesis/common/infrastructure"
	"github.com/Secreto31126/tesis/common/models"
	"github.com/google/uuid"
)

// Default error
var ErrCacheMiss = errors.New("cache miss")

// MockDB is a configurable test double for infrastructure.Database.
type MockDB struct {
	FindUserBoardsFn      func(user string, orgs []uuid.UUID) ([]models.Board, error)
	FindBoardPostItsFn    func(id uuid.UUID) ([]models.PostIts, error)
	FindPostItFn          func(id uuid.UUID) (*models.PostIts, error)
	FindBoardFn           func(id uuid.UUID) (*models.Board, error)
	DeletePostItFn        func(id uuid.UUID) ([]models.Strand, error)
	DeleteBoardFn         func(id uuid.UUID) error
	UpdatePostItFn        func(id uuid.UUID, set map[string]any) error
	CreatePostItFn        func(postIt *models.PostIts, title models.BoardPostItTitle, ptype string, pos models.Position) (*models.PostIts, error)
	CreateBoardFn         func(name, owner string, org *uuid.UUID) (*models.Board, error)
	SetBoardMemberFn      func(boardID uuid.UUID, user string, role models.BoardRole) error
	RemoveBoardMemberFn   func(boardID uuid.UUID, user string) error
	DisconnectPostItsFn   func(boardID, strandID uuid.UUID) error
	ConnectPostItsFn      func(boardID uuid.UUID, strand models.Strand) (*models.Strand, error)
	UpdateStrandFn        func(boardID, strandID uuid.UUID, patch models.StrandPatch) (*models.Strand, error)
	MovePostItFn          func(boardID, postItID uuid.UUID, pos models.Position) error
	EditTitlePostItFn     func(boardID, postItID uuid.UUID, title models.BoardPostItTitle) error
	BumpPostItFn          func(boardID, postItID uuid.UUID) error
	StylePostItFn         func(boardID, postItID uuid.UUID, patch models.CardStylePatch) (*models.CardStyle, error)
	UpdateBoardNameFn     func(id uuid.UUID, name string) error
	CountPersonalBoardsFn func(user string) (int64, error)
	CountOrgBoardsFn      func(org uuid.UUID) (int64, error)
}

var _ infrastructure.Database = (*MockDB)(nil)

func (m *MockDB) FindUserBoards(user string, orgs []uuid.UUID) ([]models.Board, error) {
	if m.FindUserBoardsFn != nil {
		return m.FindUserBoardsFn(user, orgs)
	}
	return nil, nil
}

func (m *MockDB) FindBoardPostIts(id uuid.UUID) ([]models.PostIts, error) {
	if m.FindBoardPostItsFn != nil {
		return m.FindBoardPostItsFn(id)
	}
	return nil, nil
}

func (m *MockDB) FindPostIt(id uuid.UUID) (*models.PostIts, error) {
	if m.FindPostItFn != nil {
		return m.FindPostItFn(id)
	}
	return nil, nil
}

func (m *MockDB) FindBoard(id uuid.UUID) (*models.Board, error) {
	if m.FindBoardFn != nil {
		return m.FindBoardFn(id)
	}
	return nil, nil
}

func (m *MockDB) DeletePostIt(id uuid.UUID) ([]models.Strand, error) {
	if m.DeletePostItFn != nil {
		return m.DeletePostItFn(id)
	}
	return nil, nil
}

func (m *MockDB) DeleteBoard(id uuid.UUID) error {
	if m.DeleteBoardFn != nil {
		return m.DeleteBoardFn(id)
	}
	return nil
}

func (m *MockDB) UpdatePostIt(id uuid.UUID, set map[string]any) error {
	if m.UpdatePostItFn != nil {
		return m.UpdatePostItFn(id, set)
	}
	return nil
}

func (m *MockDB) CreatePostIt(postIt *models.PostIts, title models.BoardPostItTitle, ptype string, pos models.Position) (*models.PostIts, error) {
	if m.CreatePostItFn != nil {
		return m.CreatePostItFn(postIt, title, ptype, pos)
	}
	return postIt, nil
}

func (m *MockDB) CreateBoard(name, owner string, org *uuid.UUID) (*models.Board, error) {
	if m.CreateBoardFn != nil {
		return m.CreateBoardFn(name, owner, org)
	}
	return nil, nil
}

func (m *MockDB) SetBoardMember(boardID uuid.UUID, user string, role models.BoardRole) error {
	if m.SetBoardMemberFn != nil {
		return m.SetBoardMemberFn(boardID, user, role)
	}
	return nil
}

func (m *MockDB) RemoveBoardMember(boardID uuid.UUID, user string) error {
	if m.RemoveBoardMemberFn != nil {
		return m.RemoveBoardMemberFn(boardID, user)
	}
	return nil
}

func (m *MockDB) DisconnectPostIts(boardID, strandID uuid.UUID) error {
	if m.DisconnectPostItsFn != nil {
		return m.DisconnectPostItsFn(boardID, strandID)
	}
	return nil
}

func (m *MockDB) ConnectPostIts(boardID uuid.UUID, strand models.Strand) (*models.Strand, error) {
	if m.ConnectPostItsFn != nil {
		return m.ConnectPostItsFn(boardID, strand)
	}
	return nil, nil
}

func (m *MockDB) UpdateStrand(boardID, strandID uuid.UUID, patch models.StrandPatch) (*models.Strand, error) {
	if m.UpdateStrandFn != nil {
		return m.UpdateStrandFn(boardID, strandID, patch)
	}
	return nil, nil
}

func (m *MockDB) MovePostIt(boardID, postItID uuid.UUID, pos models.Position) error {
	if m.MovePostItFn != nil {
		return m.MovePostItFn(boardID, postItID, pos)
	}
	return nil
}

func (m *MockDB) EditTitlePostIt(boardID, postItID uuid.UUID, title models.BoardPostItTitle) error {
	if m.EditTitlePostItFn != nil {
		return m.EditTitlePostItFn(boardID, postItID, title)
	}
	return nil
}

func (m *MockDB) BumpPostIt(boardID, postItID uuid.UUID) error {
	if m.BumpPostItFn != nil {
		return m.BumpPostItFn(boardID, postItID)
	}
	return nil
}

func (m *MockDB) StylePostIt(boardID, postItID uuid.UUID, patch models.CardStylePatch) (*models.CardStyle, error) {
	if m.StylePostItFn != nil {
		return m.StylePostItFn(boardID, postItID, patch)
	}
	style := patch.Apply(models.CardStyle{})
	return &style, nil
}

func (m *MockDB) UpdateBoardName(id uuid.UUID, name string) error {
	if m.UpdateBoardNameFn != nil {
		return m.UpdateBoardNameFn(id, name)
	}
	return nil
}

func (m *MockDB) CountPersonalBoards(user string) (int64, error) {
	if m.CountPersonalBoardsFn != nil {
		return m.CountPersonalBoardsFn(user)
	}
	return 0, nil
}

func (m *MockDB) CountOrgBoards(org uuid.UUID) (int64, error) {
	if m.CountOrgBoardsFn != nil {
		return m.CountOrgBoardsFn(org)
	}
	return 0, nil
}

// MockCache is a configurable test double for infrastructure.Cache.
type MockCache struct {
	FindPostItResultFn func(id uuid.UUID) (*infrastructure.CardResult, error)
	AddPostItResultFn  func(id uuid.UUID, result *infrastructure.CardResult) error
	DropPostItResultFn func(id uuid.UUID) error
}

var _ infrastructure.Cache = (*MockCache)(nil)

func (m *MockCache) FindPostItResult(id uuid.UUID) (*infrastructure.CardResult, error) {
	if m.FindPostItResultFn != nil {
		return m.FindPostItResultFn(id)
	}
	return nil, ErrCacheMiss
}

func (m *MockCache) AddPostItResult(id uuid.UUID, result *infrastructure.CardResult) error {
	if m.AddPostItResultFn != nil {
		return m.AddPostItResultFn(id, result)
	}
	return nil
}

func (m *MockCache) DropPostItResult(id uuid.UUID) error {
	if m.DropPostItResultFn != nil {
		return m.DropPostItResultFn(id)
	}
	return nil
}

// MockExecuter is a configurable test double for infrastructure.Executer.
type MockExecuter struct {
	ExecuteFn func(postit *models.PostIts) (any, error)
}

var _ infrastructure.Executer = (*MockExecuter)(nil)

func (m *MockExecuter) Execute(postit *models.PostIts) (any, error) {
	if m.ExecuteFn != nil {
		return m.ExecuteFn(postit)
	}
	return nil, nil
}

type MockSecretResolver struct {
	ResolveFn   func(scope models.SecretScope, names []string) (map[string]string, error)
	ResolveAsFn func(principal models.Principal, board uuid.UUID, refs []models.SecretRef) (map[models.SecretRef]string, error)
	CanBindFn   func(principal models.Principal, board uuid.UUID, refs []models.SecretRef) error
}

var _ infrastructure.SecretResolver = (*MockSecretResolver)(nil)

func (m *MockSecretResolver) Resolve(scope models.SecretScope, names []string) (map[string]string, error) {
	if m.ResolveFn != nil {
		return m.ResolveFn(scope, names)
	}
	return nil, nil
}

func (m *MockSecretResolver) ResolveAs(principal models.Principal, board uuid.UUID, refs []models.SecretRef) (map[models.SecretRef]string, error) {
	if m.ResolveAsFn != nil {
		return m.ResolveAsFn(principal, board, refs)
	}
	return nil, nil
}

func (m *MockSecretResolver) CanBind(principal models.Principal, board uuid.UUID, refs []models.SecretRef) error {
	if m.CanBindFn != nil {
		return m.CanBindFn(principal, board, refs)
	}
	return nil
}

// MockScopePolicy allows everything unless told otherwise.
type MockScopePolicy struct {
	CanManageFn func(principal models.Principal, scope models.SecretScope) error
	CanViewFn   func(principal models.Principal, scope models.SecretScope) error
	CanUseFn    func(principal models.Principal, board uuid.UUID, secret *models.Secret) error
}

var _ infrastructure.ScopePolicy = (*MockScopePolicy)(nil)

func (m *MockScopePolicy) CanManage(principal models.Principal, scope models.SecretScope) error {
	if m.CanManageFn != nil {
		return m.CanManageFn(principal, scope)
	}
	return nil
}

func (m *MockScopePolicy) CanView(principal models.Principal, scope models.SecretScope) error {
	if m.CanViewFn != nil {
		return m.CanViewFn(principal, scope)
	}
	return nil
}

func (m *MockScopePolicy) CanUse(principal models.Principal, board uuid.UUID, secret *models.Secret) error {
	if m.CanUseFn != nil {
		return m.CanUseFn(principal, board, secret)
	}
	return nil
}

type MockSecretStore struct {
	UpsertSecretFn         func(secret *models.Secret) error
	FindSecretsFn          func(scope models.SecretScope, names []string) ([]models.Secret, error)
	ListSecretsFn          func(scope models.SecretScope) ([]models.Secret, error)
	DeleteSecretFn         func(scope models.SecretScope, name string) error
	DeleteSecretsFn        func(scope models.SecretScope) error
	SetGrantsFn            func(scope models.SecretScope, name string, grants []models.Grant) error
	FindGrantedFn          func(audiences []models.Audience) ([]models.Secret, error)
	CountSecretsBilledToFn func(userID string) (int64, error)
}

var _ infrastructure.SecretStore = (*MockSecretStore)(nil)

func (m *MockSecretStore) UpsertSecret(secret *models.Secret) error {
	if m.UpsertSecretFn != nil {
		return m.UpsertSecretFn(secret)
	}
	return nil
}

func (m *MockSecretStore) FindSecrets(scope models.SecretScope, names []string) ([]models.Secret, error) {
	if m.FindSecretsFn != nil {
		return m.FindSecretsFn(scope, names)
	}
	return nil, nil
}

func (m *MockSecretStore) ListSecrets(scope models.SecretScope) ([]models.Secret, error) {
	if m.ListSecretsFn != nil {
		return m.ListSecretsFn(scope)
	}
	return nil, nil
}

func (m *MockSecretStore) DeleteSecret(scope models.SecretScope, name string) error {
	if m.DeleteSecretFn != nil {
		return m.DeleteSecretFn(scope, name)
	}
	return nil
}

func (m *MockSecretStore) DeleteSecrets(scope models.SecretScope) error {
	if m.DeleteSecretsFn != nil {
		return m.DeleteSecretsFn(scope)
	}
	return nil
}

func (m *MockSecretStore) SetGrants(scope models.SecretScope, name string, grants []models.Grant) error {
	if m.SetGrantsFn != nil {
		return m.SetGrantsFn(scope, name, grants)
	}
	return nil
}

func (m *MockSecretStore) FindGranted(audiences []models.Audience) ([]models.Secret, error) {
	if m.FindGrantedFn != nil {
		return m.FindGrantedFn(audiences)
	}
	return nil, nil
}

func (m *MockSecretStore) CountSecretsBilledTo(userID string) (int64, error) {
	if m.CountSecretsBilledToFn != nil {
		return m.CountSecretsBilledToFn(userID)
	}
	return 0, nil
}

// MockTokenClient is a configurable test double for infrastructure.TokenClient.
type MockTokenClient struct {
	FetchFn    func(material *models.OAuth2Material) error
	ExchangeFn func(material *models.OAuth2Material, code, redirectURI, verifier string) error
}

var _ infrastructure.TokenClient = (*MockTokenClient)(nil)

func (m *MockTokenClient) Fetch(material *models.OAuth2Material) error {
	if m.FetchFn != nil {
		return m.FetchFn(material)
	}
	return nil
}

func (m *MockTokenClient) Exchange(material *models.OAuth2Material, code, redirectURI, verifier string) error {
	if m.ExchangeFn != nil {
		return m.ExchangeFn(material, code, redirectURI, verifier)
	}
	return nil
}

// MockLocker is a configurable test double for infrastructure.Locker. It grants
// the lock unless told otherwise.
type MockLocker struct {
	AcquireFn func(key string, ttl time.Duration) (string, bool, error)
	ReleaseFn func(key, token string) error
}

var _ infrastructure.Locker = (*MockLocker)(nil)

func (m *MockLocker) Acquire(key string, ttl time.Duration) (string, bool, error) {
	if m.AcquireFn != nil {
		return m.AcquireFn(key, ttl)
	}
	return "token", true, nil
}

func (m *MockLocker) Release(key, token string) error {
	if m.ReleaseFn != nil {
		return m.ReleaseFn(key, token)
	}
	return nil
}

// MemoryLocker is an in-memory infrastructure.Locker, safe to share between
// goroutines; the TTL is ignored.
type MemoryLocker struct {
	mu    sync.Mutex
	held  map[string]string
	count int
}

var _ infrastructure.Locker = (*MemoryLocker)(nil)

func NewMemoryLocker() *MemoryLocker {
	return &MemoryLocker{held: map[string]string{}}
}

func (l *MemoryLocker) Acquire(key string, _ time.Duration) (string, bool, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if _, taken := l.held[key]; taken {
		return "", false, nil
	}
	l.count++
	token := fmt.Sprintf("token-%d", l.count)
	l.held[key] = token
	return token, true, nil
}

func (l *MemoryLocker) Release(key, token string) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.held[key] == token {
		delete(l.held, key)
	}
	return nil
}

// MockHandshakeStore is an in-memory infrastructure.HandshakeStore. Take
// removes the entry, mirroring the single-use guarantee.
type MockHandshakeStore struct {
	entries map[string][]byte
}

var _ infrastructure.HandshakeStore = (*MockHandshakeStore)(nil)

func (m *MockHandshakeStore) Put(key string, value []byte, ttl time.Duration) error {
	if m.entries == nil {
		m.entries = make(map[string][]byte)
	}
	m.entries[key] = value
	return nil
}

func (m *MockHandshakeStore) Take(key string) ([]byte, error) {
	value, ok := m.entries[key]
	if !ok {
		return nil, errors.New("no such handshake")
	}
	delete(m.entries, key)
	return value, nil
}

type MockScopePurger struct {
	PurgeFn func(scope models.SecretScope) error
}

var _ infrastructure.ScopePurger = (*MockScopePurger)(nil)

func (m *MockScopePurger) Purge(scope models.SecretScope) error {
	if m.PurgeFn != nil {
		return m.PurgeFn(scope)
	}
	return nil
}

// MemoryGroupStore is a GroupStore over a slice, enough for a service test.
type MemoryGroupStore struct {
	Groups []models.Group
}

var _ infrastructure.GroupStore = (*MemoryGroupStore)(nil)

func (m *MemoryGroupStore) CreateGroup(group *models.Group) error {
	m.Groups = append(m.Groups, *group)
	return nil
}

func (m *MemoryGroupStore) FindGroup(id uuid.UUID) (*models.Group, error) {
	for i := range m.Groups {
		if m.Groups[i].Id == id {
			group := m.Groups[i]
			return &group, nil
		}
	}
	return nil, infrastructure.ErrGroupNotFound
}

func (m *MemoryGroupStore) FindUserGroups(userID string, orgs []uuid.UUID) ([]models.Group, error) {
	var out []models.Group
	for _, group := range m.Groups {
		if group.IsMember(userID) || (group.Org != nil && slices.Contains(orgs, *group.Org)) {
			out = append(out, group)
		}
	}
	return out, nil
}

func (m *MemoryGroupStore) CountOwnedGroups(userID string) (int64, error) {
	var owned int64
	for _, group := range m.Groups {
		if group.Owner == userID {
			owned++
		}
	}
	return owned, nil
}

func (m *MemoryGroupStore) DeleteGroup(id uuid.UUID) error {
	for i := range m.Groups {
		if m.Groups[i].Id == id {
			m.Groups = append(m.Groups[:i], m.Groups[i+1:]...)
			return nil
		}
	}
	return infrastructure.ErrGroupNotFound
}

func (m *MemoryGroupStore) AddGroupMember(id uuid.UUID, userID string) error {
	for i := range m.Groups {
		if m.Groups[i].Id == id {
			if !slices.Contains(m.Groups[i].Members, userID) {
				m.Groups[i].Members = append(m.Groups[i].Members, userID)
			}
			return nil
		}
	}
	return infrastructure.ErrGroupNotFound
}

func (m *MemoryGroupStore) RemoveGroupMember(id uuid.UUID, userID string) error {
	for i := range m.Groups {
		if m.Groups[i].Id == id {
			m.Groups[i].Members = slices.DeleteFunc(m.Groups[i].Members, func(u string) bool { return u == userID })
			return nil
		}
	}
	return infrastructure.ErrGroupNotFound
}
