import type { Locale } from '$lib/paraglide/runtime';

export type UUID = string;

export type Envs = {
    name: string;
    // References to AWS Secret Manager ("type:id:name")
    key: `${'global' | 'user' | 'board' | 'post-it'}:${UUID}:${string}`
};

export type IdentityProvider = 'google' | 'password';

// The signed-in user as only they see it.
export type Profile = {
    id: UUID;
    email: string;
    email_verified: boolean;
    name: string;
    picture?: string;
    // The language their mails arrive in.
    locale: Locale;
    admin: boolean;
    identities: IdentityProvider[];
    created_at: string;
    // What they subscribed to and what it allows. An older backend sends
    // neither: read them through limitsOf ($lib/billing/can.ts).
    plan?: Plan;
    // When a paid plan stops unless it is charged again (RFC 3339).
    plan_expires?: string;
    limits?: Limits;
}

export type Plan = 'free' | 'pro' | 'max';

// What a plan allows. A board's are those of whoever pays for it: its owner,
// or the owner of its organization.
export type Limits = {
    orgs: number;
    boards_per_space: number;
    // People on a board or an organization, its owner included.
    seats: number;
    // Everyone but the owner joins a board as a viewer (Free).
    viewers_only: boolean;
    nodes_per_board: number;
    user_templates: number;
    board_templates: number;
    org_templates: number;
    secrets: number;
    groups: number;
    // The shortest a card's result is kept before it runs again, in seconds.
    min_rate: number;
    force_refresh: boolean;
    api_access: boolean;
    price_usd: number;
};

// A refusal for lack of plan (HTTP 402, error "plan_limit").
export type PlanLimitCode =
    | 'orgs' | 'boards' | 'seats' | 'nodes'
    | 'user_templates' | 'board_templates' | 'org_templates'
    | 'secrets' | 'groups' | 'force_refresh' | 'api_access' | 'editors';

export type PlanInfo = {
    plan: Plan;
    price_usd: number;
    price_ars: number;
    limits: Limits;
};

// GET /billing/plans. Without checkout the plans are only shown.
export type PlanCatalogue = {
    checkout: boolean;
    currency: string;
    plans: PlanInfo[];
};

export type SubscriptionStatus = 'none' | 'pending' | 'authorized' | 'paused' | 'canceled';

export type Subscription = {
    plan: Plan;
    status: SubscriptionStatus;
    // A downgrade that applies on the next charge.
    pending_plan?: Plan;
    amount_ars?: number;
    next_payment?: string;
    // Until when a cancelled plan lasts.
    expires?: string;
};

// How much of their own limits the caller uses.
export type Usage = {
    orgs: number;
    groups: number;
    secrets: number;
    user_templates: number;
};

// What anyone else gets to see about a user.
export type UserSummary = {
    id: UUID;
    name: string;
    email: string;
    picture?: string;
}

// Every sign-in answers this; the refresh token only travels in its cookie.
export type SessionResponse = {
    access_token: string;
    token_type: 'Bearer';
    expires_in: number;
    user: Profile;
}

export type GoogleSessionResponse = SessionResponse & {
    next: string;
}

// What someone may do on a board: viewers look, editors work on the cards,
// the owner also decides who else is on it.
export type BoardRole = "owner" | "editor" | "viewer";

export type BoardMember = {
    user: UUID;
    role: Exclude<BoardRole, "owner">;
};

export type BoardMemberSummary = {
    user: UserSummary;
    role: BoardRole;
};

// What someone is in an organization: admins own its boards and groups,
// members look at them.
export type OrgRole = "admin" | "member";

export type Org = {
    id: UUID;
    name: string;
    members: { user: UUID; role: OrgRole }[];
    created_at: string;
    role: OrgRole; // the caller's
    // Who pays for it; absent on organizations from before plans existed.
    owner?: UUID;
    // The payer's plan, whoever asks, and what the organization holds of it
    // (people, and boards of any member). Absent from older backends.
    limits?: Limits;
    seats_used?: number;
    boards_used?: number;
};

export type OrgMemberSummary = {
    user: UserSummary;
    role: OrgRole;
};

export type OrgDetail = Omit<Org, "members"> & {
    members: OrgMemberSummary[];
};

export type Paginated<T> = {
	_links: {
		first?: string;
		prev?: string;
		next?: string;
		last?: string;
	};
	_pageInfo?: {
		currentPage?: number;
		totalPages?: number;
		currentDate?: Date;
		maxDate?: Date;
	};
	results: T[];
};

export type PostIt = {
    id: UUID;
    type?: string;
    position: { x: number; y: number; };
    data: {
        title?: {
            text: string;
            vars: boolean;
        }
    } & Record<string, unknown>;
}

// What GET /post-its/:id/settings answers: the card as stored. Secret
// values never travel, params only hold "$TOKEN" names.
export type PostItSettings = {
    id: UUID;
    board: UUID;
    params: Record<string, string> | null;
    wellknown?: string;
    rate: number;
    run_as?: string;
    bindings?: Record<string, SecretRef> | null;
    // The request a card without a card type (a one-off card) runs; a card
    // made from a card type carries its type's.
    resource?: string | null;
    request?: {
        method: string;
        headers: Record<string, string> | null;
        queries: Record<string, string> | null;
        // A POST's JSON body, as text; credentials appear in it as "$NAME".
        body?: string;
    };
    response?: 'json' | 'html' | '';
    query?: Record<string, string> | null;
}

// A one-off card reads with a GET, or a POST with a JSON body.
export type OneOffMethod = 'GET' | 'POST';

// What a one-off card is created or edited with.
export type OneOffRequest = {
    resource: string;
    request: {
        method: OneOffMethod;
        headers: Record<string, string>;
        queries: Record<string, string>;
        body?: string;
    };
    response: 'json' | 'html';
    query: Record<string, string>;
    rate: number;
    bindings: Record<string, SecretRef>;
};

export type Board = {
    id: UUID;
    name: string;
    owner: UUID; // user id
    members: BoardMember[]; // everyone else on the board
    org?: UUID; // the organization it belongs to; none for a personal board
    role?: BoardRole; // the caller's
    // Only on GET /boards/:id, all three from whoever pays for the board.
    limits?: Limits;
    seats_used?: number;
    secrets_left?: number;
    postits: ({
        id: UUID;
        type?: string;
        title?: { text: string; vars: boolean; };
        position: { x: number; y: number; };
        // Goes up when the card's settings change (they live in its own
        // document); absent until the first change.
        rev?: number;
        // data: { url: `/api/post-its/${UUID}` };
    } & CardStyle)[];
    strands: Strand[];
    // Board defined env variables
    envs: Envs[];
};

// export type PostIt = {
//     id: UUID;
//     params: Map<string, string>;

//     // Used to reference "propietary" post-its, which may reference
//     // global secrets.
//     well_known?: string;

//     // If well-known, these options are NOT in the user's control,
//     // they are persisted in the DB, but completely hidden in the DTO.
//     resource: URL;
//     request: Pick<RequestInit, 'method' | 'headers' | 'body'>;
//     response: 'json';
//     // https://github.com/itchyny/gojq
//     query: string;
//     rate?: number; // A rate-less post-it should only be updated on creation
//     // Board + Post-it defined env variables
//     envs: Envs[];

//     // Whose credentials the card runs with: whoever last saved its params
//     // or bindings. Empty on cards from before this existed (board owner).
//     run_as?: string;
//     // "$TOKEN"s the card uses that do not live in the board's own scope,
//     // keyed by the token name without the dollar sign.
//     bindings?: Record<string, SecretRef>;
// }

// Which ends of a strand point at their card.
export type StrandArrow = 'none' | 'start' | 'end' | 'both';
export type StrandWidth = 'thin' | 'normal' | 'thick';
// A colour of the board's palette, drawn per theme (see $lib/strands/style.ts).
export type StrandColor = 'gray' | 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple' | 'pink';

// Every field is optional: none is a plain gray line without arrows.
export type StrandStyle = {
    label?: string;
    arrow?: StrandArrow;
    width?: StrandWidth;
    color?: StrandColor;
};

// The line around a card (see $lib/cards/style.ts).
export type CardBorder = 'none' | 'solid' | 'dashed' | 'dotted';
export type CardBorderWidth = 'thin' | 'normal' | 'thick';
// Where the text sits on the card; the vertical one shows on a card taller than its text.
export type CardTextAlign = 'left' | 'center' | 'right';
export type CardVerticalAlign = 'top' | 'middle' | 'bottom';
// Cards use the strands' palette plus white. The text follows the fill.
export type CardColor = StrandColor | 'white';

// Every field is optional: none is the usual card, without a border, as
// large as its content; a border without its own colour follows the
// card's. A size of 0 in a patch goes back to that.
export type CardStyle = {
    color?: CardColor;
    border?: CardBorder;
    border_width?: CardBorderWidth;
    border_color?: CardColor;
    text_align?: CardTextAlign;
    vertical_align?: CardVerticalAlign;
    width?: number;
    height?: number;
};

export type Strand = StrandStyle & {
    id: UUID;
    source: UUID;
    target: UUID;
};

export type SecretKind = 'api_key' | 'bearer' | 'basic' | 'oauth2';

export type OAuth2Flow = 'client_credentials' | 'authorization_code';

// A service the platform has registered its own application with. Users
// consent to it instead of bringing their own client.
export type OAuthProvider = 'google' | 'discord';

export type OAuthProviderStatus = {
    provider: OAuthProvider;
    configured: boolean;
}

export type ScopeKind = 'board' | 'member' | 'user' | 'group' | 'system';

// Who a secret belongs to. member owners are "<board id>:<user id>".
export type SecretScope = {
    kind: ScopeKind;
    owner?: string;
}

export type SecretRef = {
    scope: SecretScope;
    name: string;
}

export type AudienceKind = 'user' | 'group' | 'board';

export type Audience = {
    kind: AudienceKind;
    id: string;
}

// Lets an audience outside the scope bind the secret, everywhere or on one board.
export type Grant = {
    to: Audience;
    board?: UUID;
}

// What listing a scope's secrets returns. The value is never part of it.
export type SecretMeta = {
    scope: SecretScope;
    name: string;
    kind: SecretKind;
    grants: Grant[];
    // Only present for OAuth2 credentials.
    flow?: OAuth2Flow;
    authorized: boolean;
    // Set when the grant was obtained with the platform's application.
    provider?: OAuthProvider;
    created_at: string;
    updated_at: string;
}

export type OAuth2Config = {
    name: string;
    flow: OAuth2Flow;
    client_id: string;
    client_secret: string;
    token_url: string;
    auth_url?: string;
    scopes?: string;
}

// A personal access token as the profile lists it: never the token itself.
export type AccessToken = {
    id: UUID;
    name: string;
    // The first characters, to tell tokens apart.
    prefix: string;
    created_at: string;
    expires_at: string;
    last_used_at?: string;
}

// Only the creation response carries the token, once.
export type CreatedAccessToken = AccessToken & {
    token: string;
}

// A ready-made card, from GET /well-knowns. Admins also see the platform
// credentials it uses (system_secrets) and who last changed it.
export type WellKnownParameter = {
	/** Exact key the backend expects in the card's params. */
	key: string;
	label_en: string;
	label_es: string;
	/** "secret" renders a picker over the board's stored credentials. */
	type: 'string' | 'number' | 'secret' | 'date' | 'datetime';
	placeholder_en?: string;
	placeholder_es?: string;
	/** Prefilled value. A parameter without one must be supplied by the user. */
	default?: string;
};

export type WellKnownOutput = {
	/** Key of the card's response, usable in its title as `{{key}}`. */
	key: string;
	label_en: string;
	label_es: string;
	/** Sample value, only to preview a title before the card exists. */
	example_en: unknown;
	example_es: unknown;
};

export type WellKnown = {
	key: string;
	name_en: string;
	name_es: string;
	description_en?: string;
	description_es?: string;
	order: number;
	/** An example title for a new card, per language; may use `{{output}}`. */
	title_en: string;
	title_es: string;
	/** Empty for a card without a request, which answers with its params. */
	resource: string;
	request: {
		method: string;
		headers: Record<string, string> | null;
		queries: Record<string, string> | null;
		/** A POST's JSON body; only a post-it template has one. */
		body?: string;
	};
	response: string;
	query: Record<string, string> | null;
	rate: number;
	parameters: WellKnownParameter[] | null;
	outputs: WellKnownOutput[] | null;
	system_secrets?: Record<string, string>;
	builtin: boolean;
	updated_at?: string;
	updated_by?: string;
	/** Only on a post-it template seen as a well-known: who it belongs to. */
	scope?: PostitTemplateScope;
	/** Only on a post-it template: whether it may be dropped on this board. */
	usable?: boolean;
};

// A card type a user defines for themselves, a board or an organization. One
// language only: whichever its author writes it in.
export type PostitTemplateScope = {
	kind: 'user' | 'board' | 'org';
	/** User id, board id or organization id. */
	owner: string;
};

export type PostitTemplateParameter = {
	key: string;
	label: string;
	type: WellKnownParameter['type'];
	placeholder?: string;
	default?: string;
};

export type PostitTemplateOutput = {
	key: string;
	label: string;
	example?: unknown;
};

/** What a client sends to create or replace a post-it template. */
export type PostitTemplateBody = {
	name: string;
	description?: string;
	title: { text: string; vars: boolean };
	resource: string;
	request: {
		method: OneOffMethod;
		headers: Record<string, string>;
		queries: Record<string, string>;
		/** A POST's JSON body; a string value "$field" takes that field's value. */
		body?: string;
	};
	response: 'json' | 'html';
	query: Record<string, string>;
	rate: number;
	parameters: PostitTemplateParameter[];
	outputs: PostitTemplateOutput[];
};

export type PostitTemplate = Omit<PostitTemplateBody, 'request' | 'query' | 'parameters' | 'outputs'> & {
	key: string;
	scope: PostitTemplateScope;
	request: WellKnown['request'];
	query: Record<string, string> | null;
	parameters: PostitTemplateParameter[] | null;
	outputs: PostitTemplateOutput[] | null;
	created_by: string;
	created_at: string;
	updated_by: string;
	updated_at: string;
};

/** A post-it template as a board sees it (GET /boards/:id/postit-templates/usable). */
export type BoardPostitTemplate = PostitTemplate & { usable: boolean };
