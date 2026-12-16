package models

import (
	"errors"
	"strings"
	"testing"
)

func validWellKnown() WellKnown {
	def := "bitcoin"
	return WellKnown{
		Key:      "coin",
		NameEn:   "Coin",
		NameEs:   "Moneda",
		TitleEn:  "{{price}}",
		TitleEs:  "{{price}}",
		Resource: "https://api.example.com/price",
		Request: Request{
			Method:  "GET",
			Queries: map[string]string{"ids": "$coin", "key": "$api_key"},
			Headers: map[string]string{"Accept": "application/json"},
		},
		Response: "json",
		Query:    map[string]string{"price": ".price"},
		Rate:     60,
		Parameters: []WellKnownParameter{
			{Key: "$coin", LabelEn: "Coin", LabelEs: "Moneda", Type: ParameterString, Default: &def},
			{Key: "$day", LabelEn: "Day", LabelEs: "Día", Type: ParameterString},
		},
		Outputs: []WellKnownOutput{
			{Key: "price", LabelEn: "Price", LabelEs: "Precio", ExampleEn: 1, ExampleEs: 1},
		},
		SystemSecrets: map[string]SystemSecretName{"$api_key": SystemNasaApiKey},
	}
}

func TestWellKnownValidate(t *testing.T) {
	if err := validWellKnown().Validate(); err != nil {
		t.Fatalf("valid definition refused: %v", err)
	}

	cases := map[string]func(*WellKnown){
		"bad key":           func(wk *WellKnown) { wk.Key = "Bad-Key" },
		"missing name":      func(wk *WellKnown) { wk.NameEs = " " },
		"missing title":     func(wk *WellKnown) { wk.TitleEs = "" },
		"negative rate":     func(wk *WellKnown) { wk.Rate = -1 },
		"non-http resource": func(wk *WellKnown) { wk.Resource = "file:///etc/passwd" },
		"bad response":      func(wk *WellKnown) { wk.Response = "xml" },
		"other method":      func(wk *WellKnown) { wk.Request.Method = "PUT" },
		"undeclared in body": func(wk *WellKnown) {
			wk.Request.Method, wk.Request.Body = "POST", `{"key": "$token"}`
		},
		"body not JSON": func(wk *WellKnown) {
			wk.Request.Method, wk.Request.Body = "POST", "coin=$coin"
		},
		"no query":              func(wk *WellKnown) { wk.Query = nil; wk.Outputs = nil },
		"output/query mismatch": func(wk *WellKnown) { wk.Query = map[string]string{"other": ".x"} },
		"extra output": func(wk *WellKnown) {
			wk.Outputs = append(wk.Outputs, WellKnownOutput{Key: "x", LabelEn: "x", LabelEs: "x"})
		},
		"uppercase placeholder": func(wk *WellKnown) { wk.Request.Queries["ids"] = "$MY_KEY" },
		"undeclared placeholder": func(wk *WellKnown) {
			wk.Request.Headers["Authorization"] = "$token"
		},
		"uppercase parameter": func(wk *WellKnown) { wk.Parameters[0].Key = "$COIN" },
		"repeated parameter":  func(wk *WellKnown) { wk.Parameters[1].Key = "$coin" },
		"bad parameter type":  func(wk *WellKnown) { wk.Parameters[0].Type = "time" },
		"bad date default": func(wk *WellKnown) {
			wk.Parameters[0].Type = ParameterDate
			wk.Parameters[0].Default = new("tomorrow")
		},
		"unlabelled parameter": func(wk *WellKnown) {
			wk.Parameters[0].LabelEs = ""
		},
		"unknown system secret": func(wk *WellKnown) {
			wk.SystemSecrets["$api_key"] = "NOT_A_SECRET"
		},
		"system secret shadows a parameter": func(wk *WellKnown) {
			wk.SystemSecrets["$coin"] = SystemNasaApiKey
		},
		"static card with query": func(wk *WellKnown) { wk.Resource = "" },
	}

	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			wk := validWellKnown()
			mutate(&wk)
			if err := wk.Validate(); err == nil {
				t.Error("accepted")
			}
		})
	}
}

// A POST's body may name a parameter or a platform credential.
func TestWellKnownValidate_Post(t *testing.T) {
	wk := validWellKnown()
	wk.Request = Request{Method: "POST", Body: `{"ids": ["$coin"], "key": "$api_key"}`}
	if err := wk.Validate(); err != nil {
		t.Fatalf("POST refused: %v", err)
	}

	card, _, err := wk.Instantiate(map[string]string{"$day": "today"})
	if err != nil {
		t.Fatal(err)
	}
	if card.Request.Method != "POST" || card.Request.Body != wk.Request.Body {
		t.Errorf("card request = %+v", card.Request)
	}
}

func TestWellKnownValidate_StaticCardOutputsAreParams(t *testing.T) {
	empty := ""
	wk := WellKnown{
		Key: "note", NameEn: "Note", NameEs: "Nota",
		TitleEn:    "{{text}}",
		TitleEs:    "{{text}}",
		Parameters: []WellKnownParameter{{Key: "text", LabelEn: "Text", LabelEs: "Texto", Type: ParameterString, Default: &empty}},
		Outputs:    []WellKnownOutput{{Key: "text", LabelEn: "Text", LabelEs: "Texto"}},
	}
	if err := wk.Validate(); err != nil {
		t.Fatalf("static card refused: %v", err)
	}

	wk.Outputs[0].Key = "other"
	if err := wk.Validate(); err == nil || !strings.Contains(err.Error(), "not a parameter") {
		t.Errorf("err = %v, want an output that is not a parameter refused", err)
	}
}

func TestWellKnownInstantiate(t *testing.T) {
	wk := validWellKnown()

	if _, _, err := wk.Instantiate(nil); err != ErrWellKnownMissingVariable {
		t.Fatalf("err = %v, want the parameter without default required", err)
	}

	postit, title, err := wk.Instantiate(map[string]string{"$day": "today"})
	if err != nil {
		t.Fatalf("instantiate: %v", err)
	}
	if postit.WellKnown != "coin" || postit.Resource.String() != wk.Resource || postit.Rate != 60 {
		t.Errorf("postit = %+v", postit)
	}
	if postit.Params["$coin"] != "bitcoin" || postit.Params["$day"] != "today" {
		t.Errorf("params = %v, want the default and the supplied value", postit.Params)
	}
	if title.Text != "{{price}}" {
		t.Errorf("title = %+v", title)
	}

	// The instance never aliases the definition's maps.
	postit.Request.Queries["ids"] = "changed"
	postit.Query["price"] = "changed"
	if wk.Request.Queries["ids"] != "$coin" || wk.Query["price"] != ".price" {
		t.Error("instantiating shares maps with the definition")
	}
	// Platform credentials never reach the stored card.
	if _, leaked := postit.Params["$api_key"]; leaked {
		t.Error("a system secret placeholder became a param")
	}
}

func TestWellKnownValidate_AcceptsDateParameters(t *testing.T) {
	for _, kind := range []WellKnownParameterType{ParameterDate, ParameterDateTime} {
		wk := WellKnown{
			Key: "dated", NameEn: "Dated", NameEs: "Con fecha", TitleEn: "{{x}}", TitleEs: "{{x}}",
			Resource: "https://example.com", Request: Request{Method: "GET", Queries: map[string]string{"from": "$from"}},
			Response: "json", Query: map[string]string{"x": ".x"},
			Parameters: []WellKnownParameter{{Key: "$from", LabelEn: "From", LabelEs: "Desde", Type: kind}},
			Outputs:    []WellKnownOutput{{Key: "x", LabelEn: "X", LabelEs: "X"}},
		}
		if err := wk.Validate(); err != nil {
			t.Errorf("%s: %v", kind, err)
		}
	}
}

func TestWellKnownParameter_CheckValue(t *testing.T) {
	cases := []struct {
		kind  WellKnownParameterType
		value string
		ok    bool
	}{
		{ParameterDate, "2026-11-22", true},
		{ParameterDate, "2026-02-30", false},
		{ParameterDate, "22/11/2026", false},
		{ParameterDate, "2026-11-22T10:00:00Z", false},
		{ParameterDateTime, "2026-11-22T10:00:00Z", true},
		{ParameterDateTime, "2026-11-22T10:00:00-03:00", true},
		{ParameterDateTime, "2026-11-22T10:00", false},
		{ParameterDateTime, "2026-11-22", false},
		{ParameterString, "anything", true},
		{ParameterNumber, "not checked here", true},
	}
	for _, c := range cases {
		err := WellKnownParameter{Key: "$from", Type: c.kind}.CheckValue(c.value)
		if (err == nil) != c.ok {
			t.Errorf("%s %q: err = %v, want ok = %v", c.kind, c.value, err, c.ok)
		}
		if err != nil && !errors.Is(err, ErrInvalidParameter) {
			t.Errorf("%s %q: %v is not ErrInvalidParameter", c.kind, c.value, err)
		}
	}
}

func TestWellKnownInstantiate_ChecksDates(t *testing.T) {
	wk := WellKnown{
		Key: "dated", Resource: "https://example.com", Response: "json",
		Parameters: []WellKnownParameter{{Key: "$from", Type: ParameterDate}},
	}
	if _, _, err := wk.Instantiate(map[string]string{"$from": "mañana"}); !errors.Is(err, ErrInvalidParameter) {
		t.Errorf("got %v, want ErrInvalidParameter", err)
	}
	if _, _, err := wk.Instantiate(map[string]string{"$from": "2026-11-22"}); err != nil {
		t.Errorf("a valid date was refused: %v", err)
	}
}
