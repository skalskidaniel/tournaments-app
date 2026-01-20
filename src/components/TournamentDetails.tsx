import { useState, useEffect, FormEvent } from "react";
import { projectId, publicAnonKey } from "../utils/supabase/info";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "./ui/card";
import { Badge } from "./ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { Skeleton } from "./ui/skeleton";
import { toast } from "sonner";
import {
  ArrowLeft,
  Calendar,
  MapPin,
  Users,
  Trophy,
  Edit,
  Clock,
  Award,
  Loader2,
} from "lucide-react";
import type { Tournament, User } from "../App";
import { TournamentBracket } from "./TournamentBracket";
import { TournamentLocationMap } from "./TournamentLocationMap";

type TournamentDetailsProps = {
  tournamentId: string;
  onBack: () => void;
  user: User | null;
  accessToken: string | null;
};

type Registration = {
  userId: string;
  userName: string;
  licenseNumber: string;
  ranking: number;
};

type TournamentData = Tournament & {
  registrations: Registration[];
  bracket: any;
};

export function TournamentDetails({
  tournamentId,
  onBack,
  user,
  accessToken,
}: TournamentDetailsProps) {
  const [tournament, setTournament] = useState<TournamentData | null>(null);
  const [loading, setLoading] = useState(true);
  const [showRegisterDialog, setShowRegisterDialog] = useState(false);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [generatingBracket, setGeneratingBracket] = useState(false);
  const [editStartDateTime, setEditStartDateTime] = useState("");
  const [editRegistrationDeadline, setEditRegistrationDeadline] = useState("");

  useEffect(() => {
    fetchTournament();
  }, [tournamentId]);

  useEffect(() => {
    if (!showEditDialog || !tournament) return;
    setEditStartDateTime(toDateTimeLocalValue(tournament.startDateTime));
    setEditRegistrationDeadline(
      toDateTimeLocalValue(tournament.registrationDeadline),
    );
  }, [showEditDialog, tournament]);

  async function fetchTournament() {
    setLoading(true);
    try {
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-9e43db24/tournaments/${tournamentId}`,
        {
          headers: {
            Authorization: `Bearer ${publicAnonKey}`,
          },
        },
      );

      if (response.ok) {
        const data = await response.json();
        setTournament(data);
      }
    } catch (error) {
      console.error("Error fetching tournament:", error);
      toast.error("Failed to load tournament details");
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!accessToken) {
      toast.error("Please login to register");
      return;
    }

    setRegistering(true);
    const formData = new FormData(e.currentTarget);
    const licenseNumber = formData.get("licenseNumber") as string;
    const ranking = formData.get("ranking") as string;

    try {
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-9e43db24/tournaments/${tournamentId}/register`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: publicAnonKey,
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ licenseNumber, ranking }),
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Registration failed");
      }

      toast.success("Successfully registered for tournament!");
      setShowRegisterDialog(false);
      fetchTournament();
    } catch (error: any) {
      console.error("Registration error:", error);
      toast.error(error.message || "Failed to register");
    } finally {
      setRegistering(false);
    }
  }

  async function handleUpdateTournament(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!accessToken) return;

    setRegistering(true);
    const formData = new FormData(e.currentTarget);

    const startDateTime = (formData.get("startDateTime") as string) || "";
    const registrationDeadline =
      (formData.get("registrationDeadline") as string) || "";

    if (startDateTime && registrationDeadline) {
      const startMs = Date.parse(startDateTime);
      const deadlineMs = Date.parse(registrationDeadline);
      if (!Number.isFinite(startMs) || !Number.isFinite(deadlineMs)) {
        toast.error("Please provide valid dates");
        setRegistering(false);
        return;
      }
      if (deadlineMs > startMs) {
        toast.error(
          "Registration deadline must be on or before the tournament date",
        );
        setRegistering(false);
        return;
      }
    }

    const updates = {
      name: formData.get("name") as string,
      location: formData.get("location") as string,
      maxParticipants: parseInt(formData.get("maxParticipants") as string),
      startDateTime,
      registrationDeadline,
    };

    try {
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-9e43db24/tournaments/${tournamentId}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            apikey: publicAnonKey,
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify(updates),
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Update failed");
      }

      toast.success("Tournament updated successfully!");
      setShowEditDialog(false);
      fetchTournament();
    } catch (error: any) {
      console.error("Update error:", error);
      toast.error(error.message || "Failed to update tournament");
    } finally {
      setRegistering(false);
    }
  }

  async function generateBracket() {
    if (!accessToken) return;

    setGeneratingBracket(true);
    try {
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-9e43db24/tournaments/${tournamentId}/generate-bracket`,
        {
          method: "POST",
          headers: {
            apikey: publicAnonKey,
            Authorization: `Bearer ${accessToken}`,
          },
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to generate bracket");
      }

      toast.success("Bracket generated successfully!");
      fetchTournament();
    } catch (error: any) {
      console.error("Generate bracket error:", error);
      toast.error(error.message || "Failed to generate bracket");
    } finally {
      setGeneratingBracket(false);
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

  function toDateTimeLocalValue(dateString: string) {
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return "";
    const localMs = date.getTime() - date.getTimezoneOffset() * 60000;
    return new Date(localMs).toISOString().slice(0, 16);
  }

  function isRegistrationOpen() {
    if (!tournament) return false;
    return new Date(tournament.registrationDeadline) > new Date();
  }

  function isFullyBooked() {
    if (!tournament) return false;
    return tournament.currentParticipants >= tournament.maxParticipants;
  }

  function isUserRegistered() {
    if (!user || !tournament) return false;
    return tournament.registrations.some((r) => r.userId === user.id);
  }

  function isOrganizer() {
    if (!user || !tournament) return false;
    return tournament.organizerId === user.id;
  }

  function canGenerateBracket() {
    if (!tournament || tournament.bracketGenerated) return false;
    return new Date(tournament.registrationDeadline) < new Date();
  }

  if (loading) {
    return (
      <div>
        <Button variant="ghost" onClick={onBack} className="mb-6">
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Tournaments
        </Button>

        <Card>
          <CardHeader>
            <Skeleton className="h-8 w-3/4 mb-2" />
            <Skeleton className="h-4 w-1/2" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-64 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!tournament) {
    return (
      <div>
        <Button variant="ghost" onClick={onBack} className="mb-6">
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Tournaments
        </Button>
        <Card>
          <CardContent className="text-center py-12">
            <p className="text-gray-600">Tournament not found</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <Button variant="ghost" onClick={onBack} className="mb-6">
        <ArrowLeft className="w-4 h-4 mr-2" />
        Back to Tournaments
      </Button>

      {/* Tournament Info */}
      <Card className="mb-6">
        <CardHeader>
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <CardTitle className="text-3xl mb-2">{tournament.name}</CardTitle>
              <CardDescription className="flex items-center gap-2 text-base">
                <Badge variant="secondary" className="text-sm">
                  {tournament.discipline}
                </Badge>
                {isFullyBooked() ? (
                  <Badge className="bg-yellow-200 text-yellow-900 border-yellow-300">
                    All slots taken
                  </Badge>
                ) : isRegistrationOpen() ? (
                  <Badge className="bg-green-100 text-green-800">
                    Registration Open
                  </Badge>
                ) : (
                  <Badge variant="destructive">Registration Closed</Badge>
                )}
                {tournament.bracketGenerated && (
                  <Badge className="bg-blue-100 text-blue-800">
                    Bracket Generated
                  </Badge>
                )}
              </CardDescription>
            </div>

            {isOrganizer() && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowEditDialog(true)}
              >
                <Edit className="w-4 h-4 mr-2" />
                Edit
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent>
          <div className="grid md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <Calendar className="w-5 h-5 text-gray-400 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-gray-600">
                    Tournament Date
                  </p>
                  <p className="text-gray-900">
                    {formatDate(tournament.startDateTime)}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Clock className="w-5 h-5 text-gray-400 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-gray-600">
                    Registration Deadline
                  </p>
                  <p className="text-gray-900">
                    {formatDate(tournament.registrationDeadline)}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <MapPin className="w-5 h-5 text-gray-400 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-gray-600">Location</p>
                  <p className="text-gray-900">{tournament.location}</p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Users className="w-5 h-5 text-gray-400 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-gray-600">
                    Participants
                  </p>
                  <p className="text-gray-900">
                    {tournament.currentParticipants} /{" "}
                    {tournament.maxParticipants} registered
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Award className="w-5 h-5 text-gray-400 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-gray-600">Organizer</p>
                  <p className="text-gray-900">{tournament.organizerName}</p>
                </div>
              </div>
            </div>

            <TournamentLocationMap
              className="w-full"
              ratio={21 / 9}
              location={tournament.location}
              lat={tournament.locationLat}
              lng={tournament.locationLng}
            />
          </div>

          {/* Sponsor Logos */}
          {tournament.sponsorLogos && tournament.sponsorLogos.length > 0 && (
            <div className="mt-6 pt-6 border-t">
              <p className="text-sm font-medium text-gray-600 mb-3">Sponsors</p>
              <div className="flex gap-4 flex-wrap">
                {tournament.sponsorLogos.map((logo, index) => (
                  <div
                    key={index}
                    className="w-24 h-24 bg-white border rounded-lg flex items-center justify-center"
                  >
                    <img
                      src={logo}
                      alt={`Sponsor ${index + 1}`}
                      className="max-w-full max-h-full object-contain p-2"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="mt-6 flex gap-3">
            {user &&
              isRegistrationOpen() &&
              !isUserRegistered() &&
              tournament.currentParticipants < tournament.maxParticipants && (
                <Button onClick={() => setShowRegisterDialog(true)} size="lg">
                  <Trophy className="w-5 h-5 mr-2" />
                  Register for Tournament
                </Button>
              )}

            {isUserRegistered() && (
              <Badge className="bg-green-600 text-white px-4 py-2 text-base">
                ✓ You are registered
              </Badge>
            )}

            {user && !isUserRegistered() && isFullyBooked() && (
              <Badge className="bg-yellow-200 text-yellow-900 border-yellow-300 px-4 py-2 text-base">
                All slots taken
              </Badge>
            )}

            {!user && isRegistrationOpen() && !isFullyBooked() && (
              <Button onClick={() => setShowRegisterDialog(true)} size="lg">
                <Trophy className="w-5 h-5 mr-2" />
                Register for Tournament
              </Button>
            )}

            {!user && isFullyBooked() && (
              <Badge className="bg-yellow-200 text-yellow-900 border-yellow-300 px-4 py-2 text-base">
                All slots taken
              </Badge>
            )}

            {isOrganizer() && canGenerateBracket() && (
              <Button
                onClick={generateBracket}
                disabled={generatingBracket}
                variant="outline"
                size="lg"
              >
                {generatingBracket && (
                  <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                )}
                Generate Bracket
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Registrations */}
      {tournament.registrations && tournament.registrations.length > 0 && (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Registered Participants</CardTitle>
            <CardDescription>
              {tournament.registrations.length} participant
              {tournament.registrations.length !== 1 ? "s" : ""} registered
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid md:grid-cols-2 gap-4">
              {tournament.registrations
                .sort((a, b) => a.ranking - b.ranking)
                .map((reg) => (
                  <div
                    key={reg.userId}
                    className="flex items-center justify-between p-3 bg-gray-50 rounded-lg"
                  >
                    <div>
                      <p className="font-medium">{reg.userName}</p>
                      <p className="text-sm text-gray-600">
                        License: {reg.licenseNumber}
                      </p>
                    </div>
                    <Badge variant="outline">Rank #{reg.ranking}</Badge>
                  </div>
                ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Bracket */}
      {tournament.bracket && (
        <TournamentBracket
          bracket={tournament.bracket}
          tournamentId={tournamentId}
          user={user}
          accessToken={accessToken}
          onUpdate={fetchTournament}
        />
      )}

      {/* Register Dialog */}
      <Dialog open={showRegisterDialog} onOpenChange={setShowRegisterDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Register for Tournament</DialogTitle>
            <DialogDescription>
              {user
                ? "Enter your license number and current ranking to register"
                : "Please login to register for this tournament"}
            </DialogDescription>
          </DialogHeader>

          {user ? (
            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <Label htmlFor="licenseNumber">License Number</Label>
                <Input
                  id="licenseNumber"
                  name="licenseNumber"
                  type="text"
                  placeholder="e.g., TEN-2024-12345"
                  required
                />
                <p className="text-xs text-gray-500 mt-1">
                  Must be unique for this tournament
                </p>
              </div>

              <div>
                <Label htmlFor="ranking">Current Ranking</Label>
                <Input
                  id="ranking"
                  name="ranking"
                  type="number"
                  placeholder="e.g., 150"
                  required
                  min="1"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Lower number = higher ranking (must be unique)
                </p>
              </div>

              <div className="flex gap-2">
                <Button type="submit" disabled={registering} className="flex-1">
                  {registering && (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  )}
                  Register
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowRegisterDialog(false)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <div className="text-center py-6">
              <p className="text-gray-600 mb-4">
                You need to be logged in to register
              </p>
              <Button onClick={() => setShowRegisterDialog(false)}>
                Close
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Tournament</DialogTitle>
            <DialogDescription>Update tournament details</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleUpdateTournament} className="space-y-4">
            <div>
              <Label htmlFor="name">Tournament Name</Label>
              <Input
                id="name"
                name="name"
                type="text"
                defaultValue={tournament.name}
                required
              />
            </div>

            <div>
              <Label htmlFor="startDateTime">Tournament Date & Time</Label>
              <Input
                id="startDateTime"
                name="startDateTime"
                type="datetime-local"
                value={editStartDateTime}
                onChange={(e) => {
                  const nextStart = e.target.value;
                  setEditStartDateTime(nextStart);
                  // Keep deadline within the allowed range.
                  if (
                    editRegistrationDeadline &&
                    Date.parse(editRegistrationDeadline) > Date.parse(nextStart)
                  ) {
                    setEditRegistrationDeadline(nextStart);
                  }
                }}
                required
              />
            </div>

            <div>
              <Label htmlFor="registrationDeadline">
                Registration Deadline
              </Label>
              <Input
                id="registrationDeadline"
                name="registrationDeadline"
                type="datetime-local"
                value={editRegistrationDeadline}
                onChange={(e) => setEditRegistrationDeadline(e.target.value)}
                max={editStartDateTime || undefined}
                required
              />
              {editStartDateTime &&
                editRegistrationDeadline &&
                Date.parse(editRegistrationDeadline) >
                  Date.parse(editStartDateTime) && (
                  <p className="text-xs text-red-600 mt-1">
                    Registration deadline must be on or before the tournament
                    date.
                  </p>
                )}
            </div>

            <div>
              <Label htmlFor="location">Location</Label>
              <Input
                id="location"
                name="location"
                type="text"
                defaultValue={tournament.location}
                required
              />
            </div>

            <div>
              <Label htmlFor="maxParticipants">Max Participants</Label>
              <Input
                id="maxParticipants"
                name="maxParticipants"
                type="number"
                defaultValue={tournament.maxParticipants}
                required
                min={tournament.currentParticipants}
              />
            </div>

            <div className="flex gap-2">
              <Button type="submit" disabled={registering} className="flex-1">
                {registering && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                Update
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowEditDialog(false)}
              >
                Cancel
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
