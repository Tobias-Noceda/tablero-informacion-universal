package models

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"strings"

	"github.com/google/uuid"
)

type Request struct {
	Method  string            `bson:"method" json:"method"`
	Headers map[string]string `bson:"headers" json:"headers"`
	Queries map[string]string `bson:"queries" json:"queries"`
	Body    string            `bson:"body,omitempty" json:"body"`
}

// Normalized is the request as it is stored: GET unless it says
// otherwise, and a body only on a POST that has one.
func (r Request) Normalized() Request {
	r.Method = strings.ToUpper(r.Method)
	if r.Method == "" {
		r.Method = "GET"
	}
	if r.Method == "GET" || strings.TrimSpace(r.Body) == "" {
		r.Body = ""
	}
	return r
}

// Validate checks a normalized request: GET or POST, and a body that is one
// JSON document of at most MaxRequestBody bytes.
func (r Request) Validate() error {
	if r.Method != "GET" && r.Method != "POST" {
		return errors.New("request method must be GET or POST")
	}
	if r.Body == "" {
		return nil
	}
	if len(r.Body) > MaxRequestBody {
		return fmt.Errorf("the request body is larger than %d bytes", MaxRequestBody)
	}
	if _, err := BodyStrings(r.Body); err != nil {
		return errors.New("the request body must be one JSON document")
	}
	return nil
}

type PostIts struct {
	Id        uuid.UUID         `bson:"_id" json:"id"`
	Board     uuid.UUID         `bson:"board" json:"board"`
	Params    map[string]string `bson:"params" json:"params"`
	WellKnown string            `bson:"wellknown,omitempty" json:"wellknown"`
	Resource  *url.URL          `bson:"resource" json:"resource"`
	Request   Request           `bson:"request" json:"request"`
	Response  string            `bson:"response" json:"response"` // API response type, used to select the query parser
	Query     map[string]string `bson:"query" json:"query"`       // An object of key:query to map to, either with jq or jquery
	Rate      int               `bson:"rate" json:"rate"`         // A rate-less post-it should only be updated on creation
	Envs      []Envs            `bson:"envs" json:"envs"`         // Board + Post-it defined env variables

	// Whose credentials the card runs with: whoever last bound them. Empty
	// on cards created before this existed, which run as the board owner.
	RunAs string `bson:"runas" json:"run_as"`
	// A "$TOKEN" the card uses that does not live in the board's own scope.
	// Keyed by the token name without the dollar sign.
	Bindings map[string]SecretRef `bson:"bindings" json:"bindings"`
}

// MarshalJSON sends the resource as the URL it is, not as url.URL's fields.
func (p PostIts) MarshalJSON() ([]byte, error) {
	type plain PostIts
	var resource *string
	if p.Resource != nil {
		text := p.Resource.String()
		resource = &text
	}
	return json.Marshal(struct {
		plain
		Resource *string `json:"resource"`
	}{plain(p), resource})
}

// UnmarshalJSON reads the resource back from the URL string MarshalJSON
// writes; null or "" leave it nil.
func (p *PostIts) UnmarshalJSON(data []byte) error {
	type plain PostIts
	var wire struct {
		*plain
		Resource *string `json:"resource"`
	}
	wire.plain = (*plain)(p)
	if err := json.Unmarshal(data, &wire); err != nil {
		return err
	}

	p.Resource = nil
	if wire.Resource != nil && *wire.Resource != "" {
		resource, err := url.Parse(*wire.Resource)
		if err != nil {
			return fmt.Errorf("resource: %w", err)
		}
		p.Resource = resource
	}
	return nil
}
