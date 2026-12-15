//go:build integration

package main

import (
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"sync/atomic"
	"testing"
	"time"

	"github.com/Secreto31126/tesis/common/models"
	"github.com/Secreto31126/tesis/common/ports/safehttp"
)

// A card's answer says how long it stands and how long ago its source was
// asked, whether it just ran or comes from Redis; an edit starts over.
func TestEndToEnd_ACardsAnswerSaysHowLongItStands(t *testing.T) {
	original := safehttp.IsSafeIP
	safehttp.IsSafeIP = func(net.IP) bool { return true }
	t.Cleanup(func() { safehttp.IsSafeIP = original })

	var asked atomic.Int32
	stub := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked.Add(1)
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprint(w, `{"compra":1400,"venta":1450}`)
	}))
	defer stub.Close()

	s := newStack(t)
	owner := s.signUp("owner")
	board := owner.newBoard("caching")
	defer owner.do(http.MethodDelete, "/api/v1/boards/"+board.Id.String(), nil)

	var postit models.PostIts
	s.mustJSON(owner.do(http.MethodPost, "/api/v1/post-its",
		map[string]any{"board": board.Id, "well_known": "dolar_oficial"}), http.StatusCreated, &postit)
	resource, _ := url.Parse(stub.URL)
	if err := s.db.UpdatePostIt(postit.Id, map[string]any{"resource": resource, "rate": 3600}); err != nil {
		t.Fatalf("retarget: %v", err)
	}

	card := "/api/v1/post-its/" + postit.Id.String()
	run := func(maxAge int) (age int) {
		t.Helper()
		w := owner.do(http.MethodGet, card, nil)
		if w.Code != http.StatusOK {
			t.Fatalf("status = %d: %s", w.Code, w.Body.String())
		}
		if got, want := w.Header().Get("Cache-Control"), fmt.Sprintf("private, max-age=%d", maxAge); got != want {
			t.Errorf("Cache-Control = %q, want %q", got, want)
		}
		age, err := strconv.Atoi(w.Header().Get("Age"))
		if err != nil {
			t.Fatalf("Age = %q", w.Header().Get("Age"))
		}
		return age
	}

	if age := run(3600); age != 0 {
		t.Errorf("a run answered Age %d, want 0", age)
	}
	time.Sleep(2100 * time.Millisecond)
	if age := run(3600); age < 2 || age > 10 {
		t.Errorf("2 s later Age = %d", age)
	}
	if n := asked.Load(); n != 1 {
		t.Errorf("the source was asked %d times, want 1", n)
	}

	s.mustJSON(owner.do(http.MethodPatch, card+"/settings", map[string]any{"rate": 7200}), http.StatusNoContent, nil)
	if age := run(7200); age != 0 {
		t.Errorf("after an edit Age = %d, want 0", age)
	}
	if n := asked.Load(); n != 2 {
		t.Errorf("after an edit the source was asked %d times, want 2", n)
	}
}
