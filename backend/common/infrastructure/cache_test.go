package infrastructure

import (
	"testing"
	"time"
)

func TestCardResult_Age(t *testing.T) {
	now := time.Now()
	for name, c := range map[string]struct {
		ago  time.Duration
		want int
	}{
		"just fetched":          {0, 0},
		"whole seconds only":    {90*time.Second + 900*time.Millisecond, 90},
		"past its lifetime":     {time.Hour, 600},
		"fetched in the future": {-time.Minute, 0},
	} {
		result := &CardResult{FetchedAt: now.Add(-c.ago), Lifetime: 600}
		if got := result.Age(now); got != c.want {
			t.Errorf("%s: age = %d, want %d", name, got, c.want)
		}
	}
}
