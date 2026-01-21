import { Suspense, lazy, useEffect, useState } from "react";
import { projectId, publicAnonKey } from "./utils/supabase/info";
import { supabase } from "./utils/supabase/client";
import { TournamentList } from "./components/TournamentList";
import { Button } from "./components/ui/button";
import { Toaster } from "./components/ui/sonner";
import { toast } from "sonner";
import { Trophy, LogOut, LayoutDashboard, Plus } from "lucide-react";

const TournamentDetails = lazy(() =>
  import("./components/TournamentDetails").then((m) => ({
    default: m.TournamentDetails,
  })),
);

const AuthPage = lazy(() =>
  import("./components/AuthPage").then((m) => ({ default: m.AuthPage })),
);

const ResetPasswordPage = lazy(() =>
  import("./components/ResetPasswordPage").then((m) => ({
    default: m.ResetPasswordPage,
  })),
);

const CreateTournament = lazy(() =>
  import("./components/CreateTournament").then((m) => ({
    default: m.CreateTournament,
  })),
);

const UserDashboard = lazy(() =>
  import("./components/UserDashboard").then((m) => ({
    default: m.UserDashboard,
  })),
);

export type User = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
};

export type Tournament = {
  id: string;
  name: string;
  discipline: string;
  startDateTime: string;
  location: string;
  locationLat?: number;
  locationLng?: number;
  maxParticipants: number;
  registrationDeadline: string;
  sponsorLogos: string[];
  organizerId: string;
  organizerName: string;
  currentParticipants: number;
  bracketGenerated: boolean;
};

export default function App() {
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [view, setView] = useState<
    "list" | "details" | "auth" | "reset" | "create" | "dashboard"
  >("list");
  const [selectedTournamentId, setSelectedTournamentId] = useState<
    string | null
  >(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    checkSession();
  }, []);

  function hydrateUserFromMetadata(
    userId: string | undefined,
    metadata: any,
    emailFallback?: string,
  ) {
    if (!userId) return;
    if (!metadata && !emailFallback) return;
    const firstName =
      metadata?.firstName || metadata?.first_name || metadata?.given_name || "";
    const lastName =
      metadata?.lastName || metadata?.last_name || metadata?.family_name || "";
    const email = String(metadata?.email || emailFallback || "");

    if (!email && !firstName && !lastName) return;

    setUser((prev) => ({
      id: prev?.id || userId,
      firstName: prev?.firstName || firstName,
      lastName: prev?.lastName || lastName,
      email: prev?.email || email,
    }));
  }

  async function checkSession() {
    try {
      try {
        const url = new URL(window.location.href);
        const hashParams = new URLSearchParams(
          url.hash.startsWith("#") ? url.hash.slice(1) : url.hash,
        );

        const type = url.searchParams.get("type") || hashParams.get("type");
        const code = url.searchParams.get("code");
        const access_token = hashParams.get("access_token");
        const refresh_token = hashParams.get("refresh_token");

        if (code) {
          const { data, error } =
            await supabase.auth.exchangeCodeForSession(code);

          url.searchParams.delete("code");
          url.searchParams.delete("type");
          url.searchParams.delete("redirect_to");
          url.hash = "";
          window.history.replaceState({}, document.title, url.toString());

          if (error) {
            console.error("Error exchanging auth code:", error);
          } else if (data.session?.access_token) {
            setAccessToken(data.session.access_token);
            hydrateUserFromMetadata(
              data.session.user?.id,
              data.session.user?.user_metadata,
              data.session.user?.email,
            );
            if (type === "recovery") {
              setView("reset");
              return;
            }
            void fetchUserData(data.session.access_token);
            return;
          }
        }

        if (access_token && refresh_token) {
          const { data, error } = await supabase.auth.setSession({
            access_token,
            refresh_token,
          });

          url.hash = "";
          url.searchParams.delete("type");
          url.searchParams.delete("redirect_to");
          window.history.replaceState({}, document.title, url.toString());

          if (error) {
            console.error("Error setting session from URL:", error);
          } else if (data.session?.access_token) {
            setAccessToken(data.session.access_token);
            hydrateUserFromMetadata(
              data.session.user?.id,
              data.session.user?.user_metadata,
              data.session.user?.email,
            );
            if (type === "recovery") {
              setView("reset");
              return;
            }
            void fetchUserData(data.session.access_token);
            return;
          }
        }
      } catch (e) {
        console.warn("Failed to handle auth code redirect:", e);
      }

      const {
        data: { session },
        error,
      } = await supabase.auth.getSession();

      if (error) {
        console.error("Error getting session:", error);
        return;
      }

      if (session?.access_token) {
        setAccessToken(session.access_token);
        hydrateUserFromMetadata(
          session.user?.id,
          session.user?.user_metadata,
          session.user?.email,
        );
        void fetchUserData(session.access_token);
      }
    } catch (error) {
      console.error("Error checking session:", error);
    } finally {
      setLoading(false);
    }
  }

  async function fetchUserData(token: string) {
    try {
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-9e43db24/auth/me`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
            apikey: publicAnonKey,
          },
        },
      );

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        const message =
          (data && typeof data === "object" && "error" in data
            ? (data as any).error
            : null) || `Failed to fetch user (${response.status})`;

        if (response.status === 401) {
          try {
            await supabase.auth.signOut();
          } catch {
            // ignore
          }
          setAccessToken(null);
          setUser(null);
        }

        throw new Error(message);
      }

      const nextUser: User = {
        id: data.id,
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
      };

      setUser(nextUser);
    } catch (error) {
      console.error("Error fetching user data:", error);
      toast.error(
        error instanceof Error ? error.message : "Failed to fetch user data",
      );
      setUser(null);
    }
  }

  async function handleLogout() {
    try {
      await supabase.auth.signOut();
      setAccessToken(null);
      setUser(null);
      setView("list");
      toast.success("Logged out successfully");
    } catch (error) {
      console.error("Error logging out:", error);
      toast.error("Failed to logout");
    }
  }

  function handleViewTournament(tournamentId: string) {
    setSelectedTournamentId(tournamentId);
    setView("details");
  }

  function handleBackToList() {
    setView("list");
    setSelectedTournamentId(null);
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <Trophy className="w-12 h-12 text-blue-600 mx-auto mb-4 animate-pulse" />
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Toaster />

      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-10 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <button
              onClick={handleBackToList}
              className="flex items-center gap-2 hover:opacity-80 transition"
            >
              <Trophy className="w-8 h-8 text-blue-600" />
              <h1 className="text-2xl font-bold text-gray-900">
                TournamentHub
              </h1>
            </button>

            <div className="flex items-center gap-3">
              {user ? (
                <>
                  <span className="text-sm text-gray-600 hidden sm:inline">
                    {user.firstName} {user.lastName}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setView("dashboard")}
                    className="gap-2"
                  >
                    <LayoutDashboard className="w-4 h-4" />
                    <span className="hidden sm:inline">Dashboard</span>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setView("create")}
                    className="gap-2"
                  >
                    <Plus className="w-4 h-4" />
                    <span className="hidden sm:inline">Create Tournament</span>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleLogout}
                    className="gap-2"
                  >
                    <LogOut className="w-4 h-4" />
                    <span className="hidden sm:inline">Logout</span>
                  </Button>
                </>
              ) : (
                <Button onClick={() => setView("auth")} size="sm">
                  Login / Register
                </Button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {view === "list" && (
          <TournamentList onViewTournament={handleViewTournament} />
        )}

        {view === "details" && selectedTournamentId && (
          <Suspense fallback={<div className="text-gray-600">Loading…</div>}>
            <TournamentDetails
              tournamentId={selectedTournamentId}
              onBack={handleBackToList}
              user={user}
              accessToken={accessToken}
            />
          </Suspense>
        )}

        {view === "auth" && (
          <Suspense fallback={<div className="text-gray-600">Loading…</div>}>
            <AuthPage
              onSuccess={async (token) => {
                setAccessToken(token);
                setView("list");
                void fetchUserData(token);
              }}
            />
          </Suspense>
        )}

        {view === "reset" && (
          <Suspense fallback={<div className="text-gray-600">Loading…</div>}>
            <ResetPasswordPage
              onSuccess={async (token) => {
                setAccessToken(token);
                setView("list");
                void fetchUserData(token);
              }}
              onCancel={() => setView("auth")}
            />
          </Suspense>
        )}

        {view === "create" && user && (
          <Suspense fallback={<div className="text-gray-600">Loading…</div>}>
            <CreateTournament
              accessToken={accessToken}
              onSuccess={() => {
                setView("list");
                toast.success("Tournament created successfully!");
              }}
              onCancel={() => setView("list")}
            />
          </Suspense>
        )}

        {view === "dashboard" && user && (
          <Suspense fallback={<div className="text-gray-600">Loading…</div>}>
            <UserDashboard
              accessToken={accessToken}
              onViewTournament={handleViewTournament}
            />
          </Suspense>
        )}
      </main>
    </div>
  );
}
