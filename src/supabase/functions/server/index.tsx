import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { createClient } from "@supabase/supabase-js";
import * as storage from "./storage";

declare const Deno: any;

const app = new Hono();

app.use("*", logger(console.log));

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

const supabaseAuth = createClient(supabaseUrl, supabaseAnonKey);

function generateId() {
  return crypto.randomUUID();
}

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
    const url = new URL(candidate);
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

app.get("/make-server-9e43db24/health", (c) => {
  return c.json({ status: "ok" });
});

// ===== USER REGISTRATION & AUTH =====

app.post("/make-server-9e43db24/auth/register", async (c) => {
  try {
    const { firstName, lastName, email, password } = await c.req.json();

    if (!firstName || !lastName || !email || !password) {
      return c.json({ error: "All fields are required" }, 400);
    }

    const emailLower = email.toLowerCase();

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

    const userData = {
      id: userId,
      firstName,
      lastName,
      email: emailLower,
      confirmed: Boolean(data.user?.email_confirmed_at),
      createdAt: new Date().toISOString(),
    };

    await storage.mset(
      [`users:${userId}`, `userByEmail:${emailLower}`],
      [userData, userId],
    );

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

app.post("/make-server-9e43db24/auth/reset-password", async (c) => {
  return c.json(
    {
      error:
        "This endpoint is deprecated. Use the password reset link from Supabase email and call supabase.auth.updateUser({ password }) from the client.",
    },
    410,
  );
});

app.get("/make-server-9e43db24/auth/me", async (c) => {
  try {
    const authHeader = c.req.header("Authorization");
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

    const userId = user.id;

    const confirmed = Boolean(user.email_confirmed_at);

    const userData = await storage.get(`users:${userId}`);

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

      if (email) {
        await storage.mset(
          [`users:${userId}`, `userByEmail:${email}`],
          [newUserData, userId],
        );
      } else {
        await storage.set(`users:${userId}`, newUserData);
      }

      return c.json(newUserData);
    }

    if (
      userData &&
      typeof userData === "object" &&
      "confirmed" in (userData as any) &&
      Boolean((userData as any).confirmed) !== confirmed
    ) {
      (userData as any).confirmed = confirmed;
      await storage.set(`users:${userId}`, userData);
    }

    return c.json(userData);
  } catch (error) {
    console.log("Error fetching user info:", error);
    return c.json({ error: "Failed to fetch user info" }, 500);
  }
});

// ===== TOURNAMENTS =====

app.get("/make-server-9e43db24/tournaments", async (c) => {
  try {
    const page = parseInt(c.req.query("page") || "1");
    const search = c.req.query("search") || "";
    const pageSize = 10;

    const tournamentIds = (await storage.get("tournamentList")) || [];

    const tournamentKeys = tournamentIds.map(
      (id: string) => `tournaments:${id}`,
    );
    const tournaments = tournamentKeys.length
      ? await storage.mget(tournamentKeys)
      : [];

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

    filteredTournaments.sort(
      (a: any, b: any) =>
        new Date(a.startDateTime).getTime() -
        new Date(b.startDateTime).getTime(),
    );

    const now = new Date().toISOString();
    const upcomingTournaments = filteredTournaments.filter(
      (t: any) => t.startDateTime >= now,
    );

    const startIndex = (page - 1) * pageSize;
    const endIndex = startIndex + pageSize;
    const paginatedTournaments = upcomingTournaments.slice(
      startIndex,
      endIndex,
    );

    const tournamentsWithCounts = await Promise.all(
      paginatedTournaments.map(async (tournament: any) => {
        const registrations =
          (await storage.get(`tournamentRegistrations:${tournament.id}`)) || [];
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

app.get("/make-server-9e43db24/tournaments/:id", async (c) => {
  try {
    const tournamentId = c.req.param("id");
    const tournament = await storage.get(`tournaments:${tournamentId}`);

    if (!tournament) {
      return c.json({ error: "Tournament not found" }, 404);
    }

    const registrations =
      (await storage.get(`tournamentRegistrations:${tournamentId}`)) || [];
    const bracket = await storage.get(`tournamentBracket:${tournamentId}`);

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

    if (new Date(startDateTime) < new Date()) {
      return c.json({ error: "Cannot create tournament in the past" }, 400);
    }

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
    const userData = await storage.get(`users:${userId}`);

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

    await storage.set(`tournaments:${tournamentId}`, tournament);

    const tournamentList = (await storage.get("tournamentList")) || [];
    tournamentList.push(tournamentId);
    await storage.set("tournamentList", tournamentList);

    console.log(`Tournament created: ${name} by user ${userId}`);

    return c.json({ success: true, tournament });
  } catch (error) {
    console.log("Error creating tournament:", error);
    return c.json({ error: "Failed to create tournament" }, 500);
  }
});

app.put("/make-server-9e43db24/tournaments/:id", async (c) => {
  try {
    const userId = await verifyAuth(c.req.header("Authorization"));
    if (!userId) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const tournamentId = c.req.param("id");
    const tournament = await storage.get(`tournaments:${tournamentId}`);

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

    if (updates.startDateTime && new Date(updates.startDateTime) < new Date()) {
      return c.json({ error: "Cannot set tournament date in the past" }, 400);
    }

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
      id: tournamentId,
      organizerId: tournament.organizerId,
      updatedAt: new Date().toISOString(),
    };

    await storage.set(`tournaments:${tournamentId}`, updatedTournament);

    console.log(`Tournament updated: ${tournamentId} by user ${userId}`);

    return c.json({ success: true, tournament: updatedTournament });
  } catch (error) {
    console.log("Error updating tournament:", error);
    return c.json({ error: "Failed to update tournament" }, 500);
  }
});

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

    const tournament = await storage.get(`tournaments:${tournamentId}`);
    if (!tournament) {
      return c.json({ error: "Tournament not found" }, 404);
    }

    if (new Date(tournament.registrationDeadline) < new Date()) {
      return c.json({ error: "Registration deadline has passed" }, 400);
    }

    const registrations =
      (await storage.get(`tournamentRegistrations:${tournamentId}`)) || [];

    if (registrations.some((r: any) => r.userId === userId)) {
      return c.json({ error: "Already registered for this tournament" }, 400);
    }

    if (registrations.some((r: any) => r.licenseNumber === licenseNumber)) {
      return c.json(
        { error: "License number already registered for this tournament" },
        400,
      );
    }

    if (registrations.some((r: any) => r.ranking === parseInt(ranking))) {
      return c.json(
        { error: "Ranking already taken for this tournament" },
        400,
      );
    }

    if (registrations.length >= tournament.maxParticipants) {
      return c.json({ error: "Tournament is full" }, 400);
    }

    const userData = await storage.get(`users:${userId}`);
    const registration = {
      userId,
      userName: `${userData.firstName} ${userData.lastName}`,
      licenseNumber,
      ranking: parseInt(ranking),
      registeredAt: new Date().toISOString(),
    };

    registrations.push(registration);
    await storage.set(`tournamentRegistrations:${tournamentId}`, registrations);

    const userTournaments = (await storage.get(`userTournaments:${userId}`)) || [];
    if (!userTournaments.includes(tournamentId)) {
      userTournaments.push(tournamentId);
      await storage.set(`userTournaments:${userId}`, userTournaments);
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

app.post(
  "/make-server-9e43db24/tournaments/:id/generate-bracket",
  async (c) => {
    try {
      const tournamentId = c.req.param("id");
      const tournament = await storage.get(`tournaments:${tournamentId}`);

      if (!tournament) {
        return c.json({ error: "Tournament not found" }, 404);
      }

      if (new Date(tournament.registrationDeadline) > new Date()) {
        return c.json(
          { error: "Registration deadline has not passed yet" },
          400,
        );
      }

      if (tournament.bracketGenerated) {
        return c.json({ error: "Bracket already generated" }, 400);
      }

      const registrations =
        (await storage.get(`tournamentRegistrations:${tournamentId}`)) || [];

      if (registrations.length < 2) {
        return c.json(
          { error: "Not enough participants to generate bracket" },
          400,
        );
      }

      const sortedParticipants = [...registrations].sort(
        (a: any, b: any) => a.ranking - b.ranking,
      );

      const bracket = generateSingleEliminationBracket(sortedParticipants);

      await storage.set(`tournamentBracket:${tournamentId}`, bracket);

      tournament.bracketGenerated = true;
      await storage.set(`tournaments:${tournamentId}`, tournament);

      console.log(`Bracket generated for tournament ${tournamentId}`);

      return c.json({ success: true, bracket });
    } catch (error) {
      console.log("Error generating bracket:", error);
      return c.json({ error: "Failed to generate bracket" }, 500);
    }
  },
);

function generateSingleEliminationBracket(participants: any[]) {
  const numParticipants = participants.length;

  let bracketSize = 1;
  while (bracketSize < numParticipants) {
    bracketSize *= 2;
  }

  const numRounds = Math.log2(bracketSize);

  const firstRoundMatches = [];

  let participantIndex = 0;
  for (let i = 0; i < bracketSize / 2; i++) {
    const matchId = `round1-match${i + 1}`;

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

      const bracket = await storage.get(`tournamentBracket:${tournamentId}`);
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

      if (
        match.player1?.userId !== userId &&
        match.player2?.userId !== userId
      ) {
        return c.json(
          { error: "You are not a participant in this match" },
          403,
        );
      }

      if (
        winnerId !== match.player1?.userId &&
        winnerId !== match.player2?.userId
      ) {
        return c.json(
          { error: "Winner must be one of the match participants" },
          400,
        );
      }

      if (match.player1?.userId === userId) {
        match.player1Vote = winnerId;
      } else {
        match.player2Vote = winnerId;
      }

      if (match.player1Vote && match.player2Vote) {
        if (match.player1Vote === match.player2Vote) {
          match.winner =
            winnerId === match.player1.userId ? match.player1 : match.player2;
          match.confirmed = true;

          updateNextRoundMatch(bracket, match);

          console.log(
            `Match ${matchId} result confirmed: winner is ${winnerId}`,
          );
        } else {
          match.player1Vote = null;
          match.player2Vote = null;
          console.log(`Match ${matchId} votes conflicted and were reset`);
        }
      }

      await storage.set(`tournamentBracket:${tournamentId}`, bracket);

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

function updateNextRoundMatch(bracket: any, confirmedMatch: any) {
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

app.get("/make-server-9e43db24/user/dashboard", async (c) => {
  try {
    const userId = await verifyAuth(c.req.header("Authorization"));
    if (!userId) {
      return c.json({ error: "Unauthorized" }, 401);
    }

    const userTournamentIds = (await storage.get(`userTournaments:${userId}`)) || [];

    const tournaments = await Promise.all(
      userTournamentIds.map(async (id: string) => {
        const tournament = await storage.get(`tournaments:${id}`);
        const bracket = await storage.get(`tournamentBracket:${id}`);
        const registrations =
          (await storage.get(`tournamentRegistrations:${id}`)) || [];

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

    const validTournaments = tournaments.filter((t) => t !== null);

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
