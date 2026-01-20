import { useState, FormEvent } from "react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { toast } from "sonner";
import { Loader2, Plus, X } from "lucide-react";

type CreateTournamentProps = {
  accessToken: string | null;
  onSuccess: () => void;
  onCancel: () => void;
};

const DISCIPLINES = [
  "Tennis",
  "Chess",
  "Table Tennis",
  "Badminton",
  "Squash",
  "Pool/Billiards",
  "Darts",
  "Fighting Game",
  "Other",
];

export function CreateTournament({
  accessToken,
  onSuccess,
  onCancel,
}: CreateTournamentProps) {
  const [loading, setLoading] = useState(false);
  const [sponsorLogos, setSponsorLogos] = useState<string[]>([]);
  const [newLogoUrl, setNewLogoUrl] = useState("");
  const [selectedDiscipline, setSelectedDiscipline] = useState("");
  const [startDateTime, setStartDateTime] = useState("");
  const [registrationDeadline, setRegistrationDeadline] = useState("");

  const isRegistrationDeadlineAfterStart =
    Boolean(startDateTime) &&
    Boolean(registrationDeadline) &&
    Date.parse(registrationDeadline) > Date.parse(startDateTime);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!accessToken) {
      toast.error("Please login to create a tournament");
      return;
    }

    if (!selectedDiscipline) {
      toast.error("Please select a discipline");
      return;
    }

    if (isRegistrationDeadlineAfterStart) {
      toast.error(
        "Registration deadline must be on or before the tournament date",
      );
      return;
    }

    setLoading(true);
    const formData = new FormData(e.currentTarget);

    const tournamentData = {
      name: formData.get("name") as string,
      discipline: selectedDiscipline,
      startDateTime: (formData.get("startDateTime") as string) || startDateTime,
      location: formData.get("location") as string,
      maxParticipants: parseInt(formData.get("maxParticipants") as string),
      registrationDeadline:
        (formData.get("registrationDeadline") as string) ||
        registrationDeadline,
      sponsorLogos,
    };

    try {
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-9e43db24/tournaments`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: publicAnonKey,
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify(tournamentData),
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to create tournament");
      }

      toast.success("Tournament created successfully!");
      onSuccess();
    } catch (error: any) {
      console.error("Create tournament error:", error);
      toast.error(error.message || "Failed to create tournament");
    } finally {
      setLoading(false);
    }
  }

  function addSponsorLogo() {
    if (newLogoUrl && !sponsorLogos.includes(newLogoUrl)) {
      setSponsorLogos([...sponsorLogos, newLogoUrl]);
      setNewLogoUrl("");
    }
  }

  function removeSponsorLogo(url: string) {
    setSponsorLogos(sponsorLogos.filter((logo) => logo !== url));
  }

  // Get minimum datetime for inputs (current time)
  const now = new Date();
  const minDateTime = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);

  return (
    <Card className="max-w-3xl mx-auto">
      <CardHeader>
        <CardTitle>Create New Tournament</CardTitle>
        <CardDescription>
          Fill in the details to organize your own tournament
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid md:grid-cols-2 gap-6">
            <div>
              <Label htmlFor="name">Tournament Name *</Label>
              <Input
                id="name"
                name="name"
                type="text"
                placeholder="e.g., Spring Championship 2026"
                required
              />
            </div>

            <div>
              <Label htmlFor="discipline">Discipline *</Label>
              <Select
                value={selectedDiscipline}
                onValueChange={setSelectedDiscipline}
                required
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select discipline" />
                </SelectTrigger>
                <SelectContent>
                  {DISCIPLINES.map((discipline) => (
                    <SelectItem key={discipline} value={discipline}>
                      {discipline}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <div>
              <Label htmlFor="startDateTime">Tournament Date & Time *</Label>
              <Input
                id="startDateTime"
                name="startDateTime"
                type="datetime-local"
                min={minDateTime}
                value={startDateTime}
                onChange={(e) => setStartDateTime(e.target.value)}
                required
              />
            </div>

            <div>
              <Label htmlFor="registrationDeadline">
                Registration Deadline *
              </Label>
              <Input
                id="registrationDeadline"
                name="registrationDeadline"
                type="datetime-local"
                min={minDateTime}
                max={startDateTime || undefined}
                value={registrationDeadline}
                onChange={(e) => setRegistrationDeadline(e.target.value)}
                required
              />
              {isRegistrationDeadlineAfterStart && (
                <p className="text-xs text-red-600 mt-1">
                  Registration deadline must be on or before the tournament
                  date.
                </p>
              )}
            </div>
          </div>

          <div>
            <Label htmlFor="location">Location *</Label>
            <Input
              id="location"
              name="location"
              type="text"
              placeholder="e.g., City Sports Center, 123 Main St"
              required
            />
            <p className="text-xs text-gray-500 mt-1">Enter the full address</p>
          </div>

          <div>
            <Label htmlFor="maxParticipants">Maximum Participants *</Label>
            <Input
              id="maxParticipants"
              name="maxParticipants"
              type="number"
              placeholder="e.g., 16"
              required
              min="2"
              max="128"
            />
            <p className="text-xs text-gray-500 mt-1">
              For best bracket structure, use powers of 2 (4, 8, 16, 32, 64)
            </p>
          </div>

          <div>
            <Label>Sponsor Logos (Optional)</Label>
            <div className="flex gap-2 mt-2">
              <Input
                type="url"
                placeholder="https://example.com/logo.png"
                value={newLogoUrl}
                onChange={(e) => setNewLogoUrl(e.target.value)}
                onKeyPress={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addSponsorLogo();
                  }
                }}
              />
              <Button
                type="button"
                variant="outline"
                onClick={addSponsorLogo}
                disabled={!newLogoUrl}
              >
                <Plus className="w-4 h-4" />
              </Button>
            </div>

            {sponsorLogos.length > 0 && (
              <div className="flex flex-wrap gap-3 mt-3">
                {sponsorLogos.map((logo, index) => (
                  <div key={index} className="relative group">
                    <div className="w-20 h-20 bg-gray-100 border rounded-lg flex items-center justify-center overflow-hidden">
                      <img
                        src={logo}
                        alt={`Sponsor ${index + 1}`}
                        className="max-w-full max-h-full object-contain"
                        onError={(e) => {
                          e.currentTarget.src =
                            'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>';
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeSponsorLogo(logo)}
                      className="absolute -top-2 -right-2 bg-red-500 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex gap-3 pt-4 border-t">
            <Button
              type="submit"
              disabled={loading || isRegistrationDeadlineAfterStart}
              className="flex-1"
            >
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Create Tournament
            </Button>
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
