package postits

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
	"time"

	"github.com/Secreto31126/tesis/common/infrastructure"
	"github.com/Secreto31126/tesis/common/mocks"
	"github.com/Secreto31126/tesis/common/models"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

// liveCard is a card that fetches a resource every rate seconds. The test
// entitlements decide the plan, so rate is above every plan's minimum.
const liveRate = 3600

func liveCard() *mocks.MockDB {
	return &mocks.MockDB{FindPostItFn: func(id uuid.UUID) (*models.PostIts, error) {
		return &models.PostIts{Id: id, Board: uuid.New(), RunAs: owner, Rate: liveRate,
			Resource: &url.URL{Scheme: "https", Host: "example.com"}}, nil
	}}
}

func keptFor(age time.Duration, lifetime int) *mocks.MockCache {
	return &mocks.MockCache{FindPostItResultFn: func(uuid.UUID) (*infrastructure.CardResult, error) {
		return &infrastructure.CardResult{Data: gin.H{"value": "kept"}, FetchedAt: time.Now().Add(-age), Lifetime: lifetime}, nil
	}}
}

func wantCaching(t *testing.T, w *httptest.ResponseRecorder, control, age string) {
	t.Helper()
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d (body: %s)", w.Code, w.Body.String())
	}
	if got := w.Header().Get("Cache-Control"); got != control {
		t.Errorf("Cache-Control = %q, want %q", got, control)
	}
	if got := w.Header().Get("Age"); got != age {
		t.Errorf("Age = %q, want %q", got, age)
	}
}

func TestExecutePostIt_AFreshRunLastsTheCardsRate(t *testing.T) {
	r := setupRouter(liveCard(), nil, nil)
	wantCaching(t, do(r, http.MethodGet, "/post-its/"+uuid.NewString(), ""), "private, max-age=3600", "0")
}

func TestExecutePostIt_AKeptResultSaysItsAge(t *testing.T) {
	r := setupRouter(liveCard(), keptFor(20*time.Minute, liveRate), nil)
	w := do(r, http.MethodGet, "/post-its/"+uuid.NewString(), "")
	wantCaching(t, w, "private, max-age=3600", "1200")
	if body := w.Body.String(); body != `{"value":"kept"}` {
		t.Errorf("body = %s, want only the card's data", body)
	}
}

func TestExecutePostIt_AResultWithoutARateHasNoAge(t *testing.T) {
	r := setupRouter(nil, keptFor(24*time.Hour, 0), nil)
	wantCaching(t, do(r, http.MethodGet, "/post-its/"+uuid.NewString(), ""), "private, max-age=10", "")
}

func TestExecutePostIt_AFailureIsNotCacheable(t *testing.T) {
	run := &mocks.MockExecuter{ExecuteFn: func(*models.PostIts) (any, error) { return nil, errors.New("boom") }}
	w := do(setupRouter(liveCard(), nil, run), http.MethodGet, "/post-its/"+uuid.NewString(), "")
	if w.Code == http.StatusOK || w.Header().Get("Cache-Control") != "" || w.Header().Get("Age") != "" {
		t.Errorf("status %d with headers %v", w.Code, w.Header())
	}
}

// A forced refresh asked with the header replaces the browser's copy; asked
// in the address, it is another address and must leave no copy there.
func TestExecutePostIt_ForcedRefresh(t *testing.T) {
	r := setupRouter(liveCard(), keptFor(20*time.Minute, liveRate), nil)
	path := "/post-its/" + uuid.NewString()

	wantCaching(t, do(r, http.MethodGet, path+"?fresh=1", ""), "no-store", "")

	req := httptest.NewRequest(http.MethodGet, path, nil)
	req.Header.Set("Authorization", "Bearer "+owner)
	req.Header.Set("X-Fresh", "1")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	wantCaching(t, w, "private, max-age=3600", "0")
}
