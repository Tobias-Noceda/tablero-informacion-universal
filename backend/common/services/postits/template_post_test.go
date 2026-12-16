package postits

import (
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Secreto31126/tesis/common/infrastructure"
	"github.com/Secreto31126/tesis/common/mocks"
	"github.com/Secreto31126/tesis/common/models"
	"github.com/Secreto31126/tesis/common/ports/executer"
	"github.com/Secreto31126/tesis/common/ports/safehttp"
	"github.com/Secreto31126/tesis/common/services/access"
	"github.com/google/uuid"
)

// A card made from a POST template sends its JSON body with the fields the
// user filled in and the credential they picked, and keeps only its name.
func TestExecutePostIt_PostTemplateFillsItsBody(t *testing.T) {
	original := safehttp.IsSafeIP
	safehttp.IsSafeIP = func(net.IP) bool { return true }
	t.Cleanup(func() { safehttp.IsSafeIP = original })

	var method, contentType string
	var got map[string]any
	source := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		method, contentType = r.Method, r.Header.Get("Content-Type")
		_ = json.NewDecoder(r.Body).Decode(&got)
		fmt.Fprint(w, `{"price": 120}`)
	}))
	defer source.Close()

	key := models.NewPostitTemplateKey()
	templates := templateStubs{key: {
		Key:      key,
		Scope:    models.PostitTemplateScope{Kind: models.TemplateScopeUser, Owner: boardOwner.ID},
		Name:     "Fares",
		Title:    models.BoardPostItTitle{Text: "{{price}}", Vars: true},
		Resource: source.URL + "/fares",
		Request:  models.Request{Method: "POST", Body: `{"legs": [{"to": "$to"}], "adults": 2, "key": "$token"}`},
		Response: "json",
		Query:    map[string]string{"price": ".price"},
		Rate:     600,
		Parameters: []models.PostitTemplateParameter{
			{Key: "$to", Label: "To", Type: models.ParameterString},
			{Key: "$token", Label: "Key", Type: models.ParameterSecret},
		},
		Outputs: []models.PostitTemplateOutput{{Key: "price", Label: "Price"}},
	}}

	db := boardOf(boardOwner)
	db.CreatePostItFn = func(p *models.PostIts, _ models.BoardPostItTitle, _ string, _ models.Position) (*models.PostIts, error) {
		p.Id = uuid.New()
		return p, nil
	}
	cache := &mocks.MockCache{FindPostItResultFn: func(uuid.UUID) (*infrastructure.CardResult, error) {
		return nil, errors.New("miss")
	}}
	// A quote in either value must stay inside its JSON string.
	const secret = `s3"cret`
	resolver := &mocks.MockSecretResolver{ResolveAsFn: func(_ models.Principal, _ uuid.UUID, refs []models.SecretRef) (map[models.SecretRef]string, error) {
		return map[models.SecretRef]string{refs[0]: secret}, nil
	}}
	svc := New(db, cache, executer.New(), resolver, access.New(nil), builtins(), templates, mocks.StaticEntitlements{}, &mocks.CountingLimiter{})

	card, err := svc.CreatePostIt(boardOwner, nil, &models.PostIts{Board: uuid.New(), WellKnown: key, Params: map[string]string{"$to": `N"RT`, "$token": "$MY_KEY"}})
	if err != nil {
		t.Fatal(err)
	}
	result, err := svc.ExecutePostIt(card)
	if err != nil {
		t.Fatal(err)
	}

	if method != http.MethodPost || contentType != "application/json" {
		t.Errorf("request: %s %s", method, contentType)
	}
	want := `{"adults":2,"key":"s3\"cret","legs":[{"to":"N\"RT"}]}`
	if sent, _ := json.Marshal(got); string(sent) != want {
		t.Errorf("body = %s, want %s", sent, want)
	}
	if data, _ := json.Marshal(result.Data); string(data) != `{"price":120}` {
		t.Errorf("result = %s", data)
	}
	if stored, _ := json.Marshal(card); strings.Contains(string(stored), "cret") {
		t.Error("the card kept the secret's value")
	}
}
