import { useState, useEffect } from "react";
import { projectId, publicAnonKey } from "../utils/supabase/info";
import { Button } from "./ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "./ui/card";
import { Badge } from "./ui/badge";
import { Skeleton } from "./ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import { Calendar, MapPin, Trophy, AlertCircle } from "lucide-react";
import type { Tournament } from "../App";

type UserDashboardProps = {
  accessToken: string | null;
  onViewTournament: (tournamentId: string) => void;
};

type DashboardData = {
  upcomingTournaments: (Tournament & { upcomingMatches: any[] })[];
  pastTournaments: (Tournament & { upcomingMatches: any[] })[];
  totalMatches: number;
};

export function UserDashboard({
  accessToken,
  onViewTournament,
}: UserDashboardProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchDashboard();
  }, []);

  async function fetchDashboard() {
    if (!accessToken) return;

    setLoading(true);
    try {
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-9e43db24/user/dashboard`,
        {
          headers: {
            apikey: publicAnonKey,
            Authorization: `Bearer ${accessToken}`,
          },
        },
      );

      if (response.ok) {
        const dashboardData = await response.json();
        setData(dashboardData);
      }
    } catch (error) {
      console.error("Error fetching dashboard:", error);
    } finally {
      setLoading(false);
    }
  }

  function formatDate(dateString: string) {
    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  if (loading) {
    return (
      <div>
        <h2 className="text-3xl font-bold text-gray-900 mb-6">My Dashboard</h2>
        <div className="grid gap-6 md:grid-cols-2">
          {[...Array(4)].map((_, i) => (
            <Card key={i}>
              <CardHeader>
                <Skeleton className="h-6 w-3/4 mb-2" />
                <Skeleton className="h-4 w-1/2" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-20 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div>
        <h2 className="text-3xl font-bold text-gray-900 mb-6">My Dashboard</h2>
        <Card>
          <CardContent className="text-center py-12">
            <p className="text-gray-600">Failed to load dashboard</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const hasUpcomingMatches = data.totalMatches > 0;
  const hasUpcomingTournaments = data.upcomingTournaments.length > 0;

  return (
    <div>
      <h2 className="text-3xl font-bold text-gray-900 mb-2">My Dashboard</h2>
      <p className="text-gray-600 mb-6">
        View your tournaments and upcoming matches
      </p>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">
                  Upcoming Tournaments
                </p>
                <p className="text-3xl font-bold text-gray-900 mt-1">
                  {data.upcomingTournaments.length}
                </p>
              </div>
              <Trophy className="w-10 h-10 text-blue-500 opacity-20" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">
                  Upcoming Matches
                </p>
                <p className="text-3xl font-bold text-gray-900 mt-1">
                  {data.totalMatches}
                </p>
              </div>
              <Calendar className="w-10 h-10 text-green-500 opacity-20" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-gray-600">
                  Past Tournaments
                </p>
                <p className="text-3xl font-bold text-gray-900 mt-1">
                  {data.pastTournaments.length}
                </p>
              </div>
              <Trophy className="w-10 h-10 text-gray-500 opacity-20" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Upcoming Matches Alert */}
      {hasUpcomingMatches && (
        <Card className="mb-6 border-orange-200 bg-orange-50">
          <CardContent className="pt-6">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-orange-600 mt-0.5" />
              <div>
                <p className="font-medium text-orange-900">
                  You have {data.totalMatches} match
                  {data.totalMatches !== 1 ? "es" : ""} waiting for results
                </p>
                <p className="text-sm text-orange-700 mt-1">
                  Click on your tournaments below to view and submit match
                  results
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Tournaments */}
      <Tabs defaultValue="upcoming" className="w-full">
        <TabsList>
          <TabsTrigger value="upcoming">
            Upcoming Tournaments ({data.upcomingTournaments.length})
          </TabsTrigger>
          <TabsTrigger value="past">
            Past Tournaments ({data.pastTournaments.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="upcoming" className="mt-6">
          {!hasUpcomingTournaments ? (
            <Card>
              <CardContent className="text-center py-12">
                <Trophy className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                <p className="text-gray-600">
                  You're not registered for any upcoming tournaments
                </p>
                <p className="text-sm text-gray-500 mt-2">
                  Browse the tournament list to find and register for
                  tournaments
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-6 md:grid-cols-2">
              {data.upcomingTournaments.map((tournament) => (
                <Card
                  key={tournament.id}
                  className="hover:shadow-lg transition-shadow cursor-pointer"
                  onClick={() => onViewTournament(tournament.id)}
                >
                  <CardHeader>
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <CardTitle className="text-xl mb-1">
                          {tournament.name}
                        </CardTitle>
                        <CardDescription className="flex items-center gap-2">
                          <Badge variant="secondary">
                            {tournament.discipline}
                          </Badge>
                          {tournament.bracketGenerated ? (
                            <Badge className="bg-blue-100 text-blue-800">
                              Bracket Live
                            </Badge>
                          ) : (
                            <Badge className="bg-gray-100 text-gray-800">
                              Registrations Open
                            </Badge>
                          )}
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent>
                    <div className="space-y-3">
                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <Calendar className="w-4 h-4" />
                        <span>{formatDate(tournament.startDateTime)}</span>
                      </div>

                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <MapPin className="w-4 h-4" />
                        <span>{tournament.location}</span>
                      </div>

                      {tournament.upcomingMatches &&
                        tournament.upcomingMatches.length > 0 && (
                          <div className="pt-2 mt-2 border-t">
                            <Badge
                              variant="destructive"
                              className="bg-orange-600"
                            >
                              {tournament.upcomingMatches.length} match
                              {tournament.upcomingMatches.length !== 1
                                ? "es"
                                : ""}{" "}
                              pending
                            </Badge>
                          </div>
                        )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="past" className="mt-6">
          {data.pastTournaments.length === 0 ? (
            <Card>
              <CardContent className="text-center py-12">
                <p className="text-gray-600">No past tournaments</p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-6 md:grid-cols-2">
              {data.pastTournaments.map((tournament) => (
                <Card
                  key={tournament.id}
                  className="hover:shadow-lg transition-shadow cursor-pointer opacity-75"
                  onClick={() => onViewTournament(tournament.id)}
                >
                  <CardHeader>
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <CardTitle className="text-xl mb-1">
                          {tournament.name}
                        </CardTitle>
                        <CardDescription className="flex items-center gap-2">
                          <Badge variant="secondary">
                            {tournament.discipline}
                          </Badge>
                          <Badge variant="outline">Completed</Badge>
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent>
                    <div className="space-y-3">
                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <Calendar className="w-4 h-4" />
                        <span>{formatDate(tournament.startDateTime)}</span>
                      </div>

                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <MapPin className="w-4 h-4" />
                        <span>{tournament.location}</span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
