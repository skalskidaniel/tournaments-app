import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { createClient } from "@supabase/supabase-js";
import * as kv from "./kv_store";

// This file runs in the Supabase Edge Functions (Deno) runtime.
// It's kept inside the web workspace for convenience, so we declare Deno to satisfy TS in Vite.
declare const Deno: any;

const app = new Hono();

// Enable logger
app.use("*", logger(console.log));

// Enable CORS for all routes and methods
app.use(
  "/*",
  cors({
    origin: "*",
    allowHeaders: [
      "Content-Type",
      "Authorization",
      "apikey",
      "ApiKey",
      "x-client-info",
      "X-Client-Info",
    ],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    exposeHeaders: ["Content-Length"],
    maxAge: 600,
  }),
);

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

// Client used for validating end-user JWTs (present by default in Supabase Edge Functions).
const supabaseAuth = createClient(supabaseUrl, supabaseAnonKey);

// Optional admin client (only available if you set SUPABASE_SERVICE_ROLE_KEY as a secret).
const supabaseAdmin = supabaseServiceRoleKey
  ? createClient(supabaseUrl, supabaseServiceRoleKey)
  : null;

function requireAdminClient() {
  if (!supabaseAdmin) {
    throw new Error(
      "Server misconfigured: SUPABASE_SERVICE_ROLE_KEY is not set (required for admin auth operations)",
    );
  }
  return supabaseAdmin;
}

// Helper to generate random ID
function generateId() {
  return crypto.randomUUID();
}

// Helper to verify user authentication
async function verifyAuth(authHeader: string | null | undefined) {
  if (!authHeader) {
    console.log("verifyAuth: No auth header provided");
    return null;
  }
  const parts = authHeader.split(" ");
  const token = parts.length >= 2 ? parts[1] : null;
  if (!token) {
    console.log("verifyAuth: No token in auth header");
    return null;
  }

  if (!supabaseAnonKey) {
    console.log("verifyAuth: SUPABASE_ANON_KEY is not set");
    return null;
  }

  const {
    data: { user },
    error,
  } = await supabaseAuth.auth.getUser(token);
  if (error) {
    console.log("verifyAuth: Error getting user:", error.message, error);
    return null;
  }
  if (!user) {
    console.log("verifyAuth: No user found for token");
    return null;
  }
  console.log("verifyAuth: User authenticated successfully:", user.id);
  return user.id;
}

function extractBearerToken(authHeader: string | null | undefined) {
  if (!authHeader) return null;
  const parts = authHeader.split(" ");
  const token = parts.length >= 2 ? parts[1] : null;
  return token || null;
}

function getEmailRedirectTo(c: any): string | undefined {
  const configured =
    Deno.env.get("SITE_URL") ??
    Deno.env.get("PUBLIC_SITE_URL") ??
    Deno.env.get("APP_URL") ??
    "";

  const origin = c.req.header("Origin") ?? "";
  const referer = c.req.header("Referer") ?? "";

  const candidate = configured || origin || referer;
  if (!candidate) return undefined;

  try {
    // Prefer a stable origin (avoid redirecting into arbitrary paths).
    const url = new URL(candidate);
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

// Health check endpoint
app.get("/make-server-9e43db24/health", (c) => {
  return c.json({ status: "ok" });
});

// ===== USER REGISTRATION & AUTH =====

// Register new user
app.post("/make-server-9e43db24/auth/register", async (c) => {
  try {
    const { firstName, lastName, email, password } = await c.req.json();

    if (!firstName || !lastName || !email || !password) {
      return c.json({ error: "All fields are required" }, 400);
    }

    // Check if user already exists
    const existingUser = await kv.get(`userByEmail:${email.toLowerCase()}`);
    if (existingUser) {
      return c.json({ error: "User with this email already exists" }, 400);
    }

    const emailLower = email.toLowerCase();

    // Create user in Supabase Auth.
    // This will send a confirmation email if Email Confirmations are enabled in Supabase Auth settings.
    const emailRedirectTo = getEmailRedirectTo(c);
    const { data, error } = await supabaseAuth.auth.signUp({
      email: emailLower,
      password,
      options: {
        data: {
          firstName,
          lastName,
        },
        ...(emailRedirectTo ? { emailRedirectTo } : {}),
      },
    });

    if (error) {
      console.log("Error creating user in Supabase Auth:", error);
      return c.json({ error: error.message }, 400);
    }

    const userId = data.user?.id;
    if (!userId) {
      console.log("Sign up succeeded but no user returned:", data);
      return c.json({ error: "Registration failed" }, 500);
    }

    // Store user data in KV store
    const userData = {
      id: userId,
      firstName,
      lastName,
      email: emailLower,
      confirmed: Boolean(data.user?.email_confirmed_at),
      createdAt: new Date().toISOString(),
    };

    await kv.set(`users:${userId}`, userData);
    await kv.set(`userByEmail:${emailLower}`, userId);

    console.log(`User registered successfully: ${emailLower}`);

    return c.json({
      success: true,
      message:
        "Registration successful. Please check your email to confirm your account before logging in.",
    });
  } catch (error) {
    console.log("Error during registration:", error);
    return c.json({ error: "Registration failed" }, 500);
  }
});

// Request password reset
app.post("/make-server-9e43db24/auth/forgot-password", async (c) => {
  try {
    const { email } = await c.req.json();

    if (!email) {
      return c.json({ error: "Email is required" }, 400);
    }

    const emailLower = String(email).toLowerCase();
    const redirectTo = getEmailRedirectTo(c);

    const { error } = await supabaseAuth.auth.resetPasswordForEmail(
      emailLower,
      redirectTo ? { redirectTo } : undefined,
    );

    if (error) {
      console.log("Error requesting password reset:", error);
      // Intentionally don't reveal whether the user exists.
      // Still surface true validation errors.
      if (
        error.message.toLowerCase().includes("invalid") ||
        error.message.toLowerCase().includes("email")
      ) {
        return c.json({ error: error.message }, 400);
      }
    }

    console.log(`Password reset requested for: ${emailLower}`);

    return c.json({
      success: true,
      message: "If an account exists, a password reset link has been sent",
    });
  } catch (error) {
    console.log("Error during password reset request:", error);
    return c.json({ error: "Failed to process request" }, 500);
  }
});

// Reset password
app.post("/make-server-9e43db24/auth/reset-password", async (c) => {
  return c.json(
    {
      error:
        "This endpoint is deprecated. Use the password reset link from Supabase email and call supabase.auth.updateUser({ password }) from the client.",
    },
    410,
  );
});

// Get current user info
app.get("/make-server-9e43db24/auth/me", async (c) => {
  try {
    const authHeader = c.req.header("Authorization");
    const userId = await verifyAuth(authHeader);
    if (!userId) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const token = extractBearerToken(authHeader);
    if (!token) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const {
      data: { user },
      error: userError,
    } = await supabaseAuth.auth.getUser(token);

    if (userError || !user) {
      console.log("/auth/me: Failed to read user from JWT:", userError);
      return c.json({ error: "Unauthorized" }, 401);
    }

    const confirmed = Boolean(user.email_confirmed_at);

    const userData = await kv.get(`users:${userId}`);

    // If the profile isn't in KV (e.g. the account was created outside our /auth/register
    // endpoint), create a minimal profile from Supabase Auth so the app can function.
    if (!userData) {
      const email = user.email?.toLowerCase() ?? "";
      const metadata: any = user.user_metadata ?? {};
      const firstName =
        metadata.firstName || metadata.first_name || metadata.given_name || "";
      const lastName =
        metadata.lastName || metadata.last_name || metadata.family_name || "";

      const newUserData = {
        id: userId,
        firstName,
        lastName,
        email,
        confirmed,
        createdAt: new Date().toISOString(),
        source: "autoprovisioned",
      };

      await kv.set(`users:${userId}`, newUserData);
      if (email) {
        const existing = await kv.get(`userByEmail:${email}`);
        if (!existing) {
          await kv.set(`userByEmail:${email}`, userId);
        }
      }

      return c.json(newUserData);
    }

    // Keep KV profile in sync with Supabase email confirmation state.
    if (
      userData &&
      typeof userData === "object" &&
      "confirmed" in (userData as any) &&
      Boolean((userData as any).confirmed) !== confirmed
    ) {
      (userData as any).confirmed = confirmed;
      await kv.set(`users:${userId}`, userData);
    }

    return c.json(userData);
  } catch (error) {
    console.log("Error fetching user info:", error);
    return c.json({ error: "Failed to fetch user info" }, 500);
  }
});

// Helper endpoint to manually confirm user email (for fixing broken accounts)
app.post("/make-server-9e43db24/auth/fix-account", async (c) => {
  return c.json(
    {
      error:
        "This endpoint is disabled. Use Supabase email confirmation links instead.",
    },
    410,
  );
});

// ===== TOURNAMENTS =====

// Get all tournaments (paginated and searchable)
app.get("/make-server-9e43db24/tournaments", async (c) => {
  try {
    const page = parseInt(c.req.query("page") || "1");
    const search = c.req.query("search") || "";
    const pageSize = 10;

    // Get all tournament IDs
    const tournamentIds = (await kv.get("tournamentList")) || [];

    // Get all tournaments
    const tournaments = await Promise.all(
      tournamentIds.map((id: string) => kv.get(`tournaments:${id}`)),
    );

    // Filter out null values and apply search
    let filteredTournaments = tournaments.filter((t) => t !== null);

    if (search) {
      const searchLower = search.toLowerCase();
      filteredTournaments = filteredTournaments.filter(
        (t: any) =>
          t.name.toLowerCase().includes(searchLower) ||
          t.discipline.toLowerCase().includes(searchLower) ||
          t.location.toLowerCase().includes(searchLower),
      );
    }

    // Sort by date (upcoming first)
    filteredTournaments.sort(
      (a: any, b: any) =>
        new Date(a.startDateTime).getTime() -
        new Date(b.startDateTime).getTime(),
    );

    // Filter only upcoming tournaments
    const now = new Date().toISOString();
    const upcomingTournaments = filteredTournaments.filter(
      (t: any) => t.startDateTime >= now,
    );

    // Paginate
    const startIndex = (page - 1) * pageSize;
    const endIndex = startIndex + pageSize;
    const paginatedTournaments = upcomingTournaments.slice(
      startIndex,
      endIndex,
    );

    // Get participant counts for each tournament
    const tournamentsWithCounts = await Promise.all(
      paginatedTournaments.map(async (tournament: any) => {
        const registrations =
          (await kv.get(`tournamentRegistrations:${tournament.id}`)) || [];
        return {
          ...tournament,
          currentParticipants: registrations.length,
        };
      }),
    );

    return c.json({
      tournaments: tournamentsWithCounts,
      totalPages: Math.ceil(upcomingTournaments.length / pageSize),
      currentPage: page,
      totalTournaments: upcomingTournaments.length,
    });
  } catch (error) {
    console.log("Error fetching tournaments:", error);
    return c.json({ error: "Failed to fetch tournaments" }, 500);
  }
});

// Get single tournament by ID
app.get("/make-server-9e43db24/tournaments/:id", async (c) => {
  try {
    const tournamentId = c.req.param("id");
    const tournament = await kv.get(`tournaments:${tournamentId}`);

    if (!tournament) {
      return c.json({ error: "Tournament not found" }, 404);
    }

    const registrations =
      (await kv.get(`tournamentRegistrations:${tournamentId}`)) || [];
    const bracket = await kv.get(`tournamentBracket:${tournamentId}`);

    return c.json({
      ...tournament,
      currentParticipants: registrations.length,
      registrations,
      bracket,
    });
  } catch (error) {
    console.log("Error fetching tournament:", error);
    return c.json({ error: "Failed to fetch tournament" }, 500);
  }
});

// Create new tournament
app.post("/make-server-9e43db24/tournaments", async (c) => {
  try {
    const userId = await verifyAuth(c.req.header("Authorization"));
    if (!userId) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const tournamentData = await c.req.json();
    const {
      name,
      discipline,
      startDateTime,
      location,
      locationLat,
      locationLng,
      maxParticipants,
      registrationDeadline,
      sponsorLogos,
    } = tournamentData;

    if (
      !name ||
      !discipline ||
      !startDateTime ||
      !location ||
      !maxParticipants ||
      !registrationDeadline
    ) {
      return c.json({ error: "Missing required fields" }, 400);
    }

    // Validate date is not in the past
    if (new Date(startDateTime) < new Date()) {
      return c.json({ error: "Cannot create tournament in the past" }, 400);
    }

    // Validate registration deadline is not after tournament start
    const startMs = Date.parse(startDateTime);
    const deadlineMs = Date.parse(registrationDeadline);
    if (!Number.isFinite(startMs) || !Number.isFinite(deadlineMs)) {
      return c.json(
        { error: "Invalid startDateTime or registrationDeadline" },
        400,
      );
    }
    if (deadlineMs > startMs) {
      return c.json(
        {
          error:
            "Registration deadline must be on or before the tournament date",
        },
        400,
      );
    }

    const tournamentId = generateId();
    const userData = await kv.get(`users:${userId}`);

    const tournament = {
      id: tournamentId,
      name,
      discipline,
      startDateTime,
      location,
      locationLat: locationLat || null,
      locationLng: locationLng || null,
      maxParticipants: parseInt(maxParticipants),
      registrationDeadline,
      sponsorLogos: sponsorLogos || [],
      organizerId: userId,
      organizerName: `${userData.firstName} ${userData.lastName}`,
      createdAt: new Date().toISOString(),
      bracketGenerated: false,
    };

    await kv.set(`tournaments:${tournamentId}`, tournament);

    // Update tournament list
    const tournamentList = (await kv.get("tournamentList")) || [];
    tournamentList.push(tournamentId);
    await kv.set("tournamentList", tournamentList);

    console.log(`Tournament created: ${name} by user ${userId}`);

    return c.json({ success: true, tournament });
  } catch (error) {
    console.log("Error creating tournament:", error);
    return c.json({ error: "Failed to create tournament" }, 500);
  }
});

// Update tournament
app.put("/make-server-9e43db24/tournaments/:id", async (c) => {
  try {
    const userId = await verifyAuth(c.req.header("Authorization"));
    if (!userId) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const tournamentId = c.req.param("id");
    const tournament = await kv.get(`tournaments:${tournamentId}`);

    if (!tournament) {
      return c.json({ error: "Tournament not found" }, 404);
    }

    if (tournament.organizerId !== userId) {
      return c.json(
        { error: "Only the organizer can edit this tournament" },
        403,
      );
    }

    const updates = await c.req.json();

    // Validate date if being updated
    if (updates.startDateTime && new Date(updates.startDateTime) < new Date()) {
      return c.json({ error: "Cannot set tournament date in the past" }, 400);
    }

    // Validate registration deadline is not after tournament start (when either is updated)
    if (updates.startDateTime || updates.registrationDeadline) {
      const nextStartDateTime =
        updates.startDateTime ?? tournament.startDateTime;
      const nextRegistrationDeadline =
        updates.registrationDeadline ?? tournament.registrationDeadline;

      const nextStartMs = Date.parse(nextStartDateTime);
      const nextDeadlineMs = Date.parse(nextRegistrationDeadline);
      if (!Number.isFinite(nextStartMs) || !Number.isFinite(nextDeadlineMs)) {
        return c.json(
          { error: "Invalid startDateTime or registrationDeadline" },
          400,
        );
      }
      if (nextDeadlineMs > nextStartMs) {
        return c.json(
          {
            error:
              "Registration deadline must be on or before the tournament date",
          },
          400,
        );
      }
    }

    const updatedTournament = {
      ...tournament,
      ...updates,
      id: tournamentId, // Ensure ID doesn't change
      organizerId: tournament.organizerId, // Ensure organizer doesn't change
      updatedAt: new Date().toISOString(),
    };

    await kv.set(`tournaments:${tournamentId}`, updatedTournament);

    console.log(`Tournament updated: ${tournamentId} by user ${userId}`);

    return c.json({ success: true, tournament: updatedTournament });
  } catch (error) {
    console.log("Error updating tournament:", error);
    return c.json({ error: "Failed to update tournament" }, 500);
  }
});

// Register for tournament
app.post("/make-server-9e43db24/tournaments/:id/register", async (c) => {
  try {
    const userId = await verifyAuth(c.req.header("Authorization"));
    if (!userId) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const tournamentId = c.req.param("id");
    const { licenseNumber, ranking } = await c.req.json();

    if (!licenseNumber || ranking === undefined || ranking === null) {
      return c.json({ error: "License number and ranking are required" }, 400);
    }

    const tournament = await kv.get(`tournaments:${tournamentId}`);
    if (!tournament) {
      return c.json({ error: "Tournament not found" }, 404);
    }

    // Check if registration deadline has passed
    if (new Date(tournament.registrationDeadline) < new Date()) {
      return c.json({ error: "Registration deadline has passed" }, 400);
    }

    const registrations =
      (await kv.get(`tournamentRegistrations:${tournamentId}`)) || [];

    // Check if already registered
    if (registrations.some((r: any) => r.userId === userId)) {
      return c.json({ error: "Already registered for this tournament" }, 400);
    }

    // Check if license number is unique for this tournament
    if (registrations.some((r: any) => r.licenseNumber === licenseNumber)) {
      return c.json(
        { error: "License number already registered for this tournament" },
        400,
      );
    }

    // Check if ranking is unique for this tournament
    if (registrations.some((r: any) => r.ranking === parseInt(ranking))) {
      return c.json(
        { error: "Ranking already taken for this tournament" },
        400,
      );
    }

    // Check max participants
    if (registrations.length >= tournament.maxParticipants) {
      return c.json({ error: "Tournament is full" }, 400);
    }

    const userData = await kv.get(`users:${userId}`);
    const registration = {
      userId,
      userName: `${userData.firstName} ${userData.lastName}`,
      licenseNumber,
      ranking: parseInt(ranking),
      registeredAt: new Date().toISOString(),
    };

    registrations.push(registration);
    await kv.set(`tournamentRegistrations:${tournamentId}`, registrations);

    // Update user's tournament list
    const userTournaments = (await kv.get(`userTournaments:${userId}`)) || [];
    if (!userTournaments.includes(tournamentId)) {
      userTournaments.push(tournamentId);
      await kv.set(`userTournaments:${userId}`, userTournaments);
    }

    console.log(`User ${userId} registered for tournament ${tournamentId}`);

    return c.json({
      success: true,
      message: "Successfully registered for tournament",
    });
  } catch (error) {
    console.log("Error registering for tournament:", error);
    return c.json({ error: "Failed to register for tournament" }, 500);
  }
});

// Generate tournament bracket (called after deadline)
app.post(
  "/make-server-9e43db24/tournaments/:id/generate-bracket",
  async (c) => {
    try {
      const tournamentId = c.req.param("id");
      const tournament = await kv.get(`tournaments:${tournamentId}`);

      if (!tournament) {
        return c.json({ error: "Tournament not found" }, 404);
      }

      // Check if deadline has passed
      if (new Date(tournament.registrationDeadline) > new Date()) {
        return c.json(
          { error: "Registration deadline has not passed yet" },
          400,
        );
      }

      // Check if bracket already generated
      if (tournament.bracketGenerated) {
        return c.json({ error: "Bracket already generated" }, 400);
      }

      const registrations =
        (await kv.get(`tournamentRegistrations:${tournamentId}`)) || [];

      if (registrations.length < 2) {
        return c.json(
          { error: "Not enough participants to generate bracket" },
          400,
        );
      }

      // Sort by ranking (lower number = better ranking = higher seed)
      const sortedParticipants = [...registrations].sort(
        (a: any, b: any) => a.ranking - b.ranking,
      );

      // Generate single elimination bracket
      const bracket = generateSingleEliminationBracket(sortedParticipants);

      await kv.set(`tournamentBracket:${tournamentId}`, bracket);

      tournament.bracketGenerated = true;
      await kv.set(`tournaments:${tournamentId}`, tournament);

      console.log(`Bracket generated for tournament ${tournamentId}`);

      return c.json({ success: true, bracket });
    } catch (error) {
      console.log("Error generating bracket:", error);
      return c.json({ error: "Failed to generate bracket" }, 500);
    }
  },
);

// Helper function to generate single elimination bracket
function generateSingleEliminationBracket(participants: any[]) {
  const numParticipants = participants.length;

  // Find the next power of 2
  let bracketSize = 1;
  while (bracketSize < numParticipants) {
    bracketSize *= 2;
  }

  // Calculate number of rounds
  const numRounds = Math.log2(bracketSize);

  // Create matches for first round
  const firstRoundMatches = [];
  const numByes = bracketSize - numParticipants;

  let participantIndex = 0;
  for (let i = 0; i < bracketSize / 2; i++) {
    const matchId = `round1-match${i + 1}`;

    // Seeding: 1 vs last, 2 vs second-to-last, etc.
    let player1 = null;
    let player2 = null;

    if (participantIndex < participants.length) {
      player1 = participants[participantIndex];
      participantIndex++;
    }

    if (participantIndex < participants.length) {
      player2 = participants[participants.length - participantIndex];
      participantIndex++;
    }

    // Handle byes
    let winner = null;
    if (!player2 && player1) {
      winner = player1;
    }

    firstRoundMatches.push({
      id: matchId,
      round: 1,
      matchNumber: i + 1,
      player1,
      player2,
      winner,
      player1Vote: null,
      player2Vote: null,
      confirmed: !!winner,
    });
  }

  // Create empty matches for subsequent rounds
  const allMatches = [...firstRoundMatches];
  let previousRoundMatches = firstRoundMatches;

  for (let round = 2; round <= numRounds; round++) {
    const roundMatches = [];
    const numMatchesInRound = bracketSize / Math.pow(2, round);

    for (let i = 0; i < numMatchesInRound; i++) {
      const matchId = `round${round}-match${i + 1}`;
      roundMatches.push({
        id: matchId,
        round,
        matchNumber: i + 1,
        player1: null,
        player2: null,
        winner: null,
        player1Vote: null,
        player2Vote: null,
        confirmed: false,
        feedsFrom: [
          previousRoundMatches[i * 2].id,
          previousRoundMatches[i * 2 + 1].id,
        ],
      });
    }

    allMatches.push(...roundMatches);
    previousRoundMatches = roundMatches;
  }

  return {
    matches: allMatches,
    numRounds,
    bracketSize,
    generatedAt: new Date().toISOString(),
  };
}

// Submit match result
app.post(
  "/make-server-9e43db24/tournaments/:tournamentId/matches/:matchId/result",
  async (c) => {
    try {
      const userId = await verifyAuth(c.req.header("Authorization"));
      if (!userId) {
        return c.json({ error: "Unauthorized" }, 401);
      }

      const tournamentId = c.req.param("tournamentId");
      const matchId = c.req.param("matchId");
      const { winnerId } = await c.req.json();

      if (!winnerId) {
        return c.json({ error: "Winner must be specified" }, 400);
      }

      const bracket = await kv.get(`tournamentBracket:${tournamentId}`);
      if (!bracket) {
        return c.json({ error: "Bracket not found" }, 404);
      }

      const match = bracket.matches.find((m: any) => m.id === matchId);
      if (!match) {
        return c.json({ error: "Match not found" }, 404);
      }

      if (match.confirmed) {
        return c.json({ error: "Match result already confirmed" }, 400);
      }

      // Check if user is a participant in this match
      if (
        match.player1?.userId !== userId &&
        match.player2?.userId !== userId
      ) {
        return c.json(
          { error: "You are not a participant in this match" },
          403,
        );
      }

      // Check if winner is one of the players
      if (
        winnerId !== match.player1?.userId &&
        winnerId !== match.player2?.userId
      ) {
        return c.json(
          { error: "Winner must be one of the match participants" },
          400,
        );
      }

      // Record the vote
      if (match.player1?.userId === userId) {
        match.player1Vote = winnerId;
      } else {
        match.player2Vote = winnerId;
      }

      // Check if both players have voted
      if (match.player1Vote && match.player2Vote) {
        if (match.player1Vote === match.player2Vote) {
          // Agreement - confirm result
          match.winner =
            winnerId === match.player1.userId ? match.player1 : match.player2;
          match.confirmed = true;

          // Update next round match
          updateNextRoundMatch(bracket, match);

          console.log(
            `Match ${matchId} result confirmed: winner is ${winnerId}`,
          );
        } else {
          // Disagreement - reset votes
          match.player1Vote = null;
          match.player2Vote = null;
          console.log(`Match ${matchId} votes conflicted and were reset`);
        }
      }

      await kv.set(`tournamentBracket:${tournamentId}`, bracket);

      return c.json({
        success: true,
        match,
        message: match.confirmed
          ? "Result confirmed!"
          : match.player1Vote && match.player2Vote
            ? "Results conflicted - please re-enter"
            : "Vote recorded, waiting for opponent",
      });
    } catch (error) {
      console.log("Error submitting match result:", error);
      return c.json({ error: "Failed to submit result" }, 500);
    }
  },
);

// Helper to update next round match when current match is confirmed
function updateNextRoundMatch(bracket: any, confirmedMatch: any) {
  // Find the next round match that this match feeds into
  const nextRoundMatch = bracket.matches.find(
    (m: any) => m.feedsFrom && m.feedsFrom.includes(confirmedMatch.id),
  );

  if (nextRoundMatch && confirmedMatch.winner) {
    const feedIndex = nextRoundMatch.feedsFrom.indexOf(confirmedMatch.id);

    if (feedIndex === 0) {
      nextRoundMatch.player1 = confirmedMatch.winner;
    } else {
      nextRoundMatch.player2 = confirmedMatch.winner;
    }

    // If opponent exists, check for byes
    if (nextRoundMatch.player1 && !nextRoundMatch.player2) {
      nextRoundMatch.winner = nextRoundMatch.player1;
      nextRoundMatch.confirmed = true;
      updateNextRoundMatch(bracket, nextRoundMatch);
    } else if (nextRoundMatch.player2 && !nextRoundMatch.player1) {
      nextRoundMatch.winner = nextRoundMatch.player2;
      nextRoundMatch.confirmed = true;
      updateNextRoundMatch(bracket, nextRoundMatch);
    }
  }
}

// Get user's tournaments and upcoming matches
app.get("/make-server-9e43db24/user/dashboard", async (c) => {
  try {
    const userId = await verifyAuth(c.req.header("Authorization"));
    if (!userId) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const userTournamentIds = (await kv.get(`userTournaments:${userId}`)) || [];

    // Get tournament details
    const tournaments = await Promise.all(
      userTournamentIds.map(async (id: string) => {
        const tournament = await kv.get(`tournaments:${id}`);
        const bracket = await kv.get(`tournamentBracket:${id}`);
        const registrations =
          (await kv.get(`tournamentRegistrations:${id}`)) || [];

        // Find user's upcoming matches
        const upcomingMatches =
          bracket?.matches.filter(
            (m: any) =>
              !m.confirmed &&
              (m.player1?.userId === userId || m.player2?.userId === userId),
          ) || [];

        return {
          ...tournament,
          bracket,
          currentParticipants: registrations.length,
          upcomingMatches,
        };
      }),
    );

    // Filter out null values
    const validTournaments = tournaments.filter((t) => t !== null);

    // Separate into upcoming and past
    const now = new Date().toISOString();
    const upcomingTournaments = validTournaments.filter(
      (t) => t.startDateTime >= now,
    );
    const pastTournaments = validTournaments.filter(
      (t) => t.startDateTime < now,
    );

    return c.json({
      upcomingTournaments,
      pastTournaments,
      totalMatches: upcomingTournaments.reduce(
        (sum, t) => sum + (t.upcomingMatches?.length || 0),
        0,
      ),
    });
  } catch (error) {
    console.log("Error fetching user dashboard:", error);
    return c.json({ error: "Failed to fetch dashboard data" }, 500);
  }
});

Deno.serve(app.fetch);
