package infrastructure

import (
	"time"

	"github.com/google/uuid"
)

// CardResult is what a card answered, when its source was asked, and for how
// many seconds it stands (0: until the card changes).
type CardResult struct {
	Data      any       `json:"data"`
	FetchedAt time.Time `json:"fetched_at"`
	Lifetime  int       `json:"lifetime"`
}

// Age is how many whole seconds ago the source was asked, never past the
// result's lifetime nor negative (the clocks of two instances may differ).
func (r *CardResult) Age(now time.Time) int {
	age := int(now.Sub(r.FetchedAt) / time.Second)
	return max(0, min(age, r.Lifetime))
}

type Cache interface {
	FindPostItResult(id uuid.UUID) (*CardResult, error)
	// AddPostItResult keeps the result for its lifetime.
	AddPostItResult(id uuid.UUID, result *CardResult) error
	DropPostItResult(id uuid.UUID) error
}
