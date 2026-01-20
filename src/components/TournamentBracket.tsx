import { useState, FormEvent } from "react";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { RadioGroup, RadioGroupItem } from "./ui/radio-group";
import { Label } from "./ui/label";
import { toast } from "sonner";
import { Trophy, Loader2, CheckCircle } from "lucide-react";
import type { User } from "../App";

type Match = {
  id: string;
  round: number;
  matchNumber: number;
  player1: any;
  player2: any;
  winner: any;
  player1Vote: string | null;
  player2Vote: string | null;
  confirmed: boolean;
  feedsFrom?: string[];
};

type Bracket = {
  matches: Match[];
  numRounds: number;
  bracketSize: number;
};

type TournamentBracketProps = {
  bracket: Bracket;
  tournamentId: string;
  user: User | null;
  accessToken: string | null;
  onUpdate: () => void;
};

export function TournamentBracket({
  bracket,
  tournamentId,
  user,
  accessToken,
  onUpdate,
}: TournamentBracketProps) {
  const [selectedMatch, setSelectedMatch] = useState<Match | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmitResult(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!accessToken || !selectedMatch) return;

    const formData = new FormData(e.currentTarget);
    const winnerId = formData.get("winner") as string;

    setSubmitting(true);
    try {
      const response = await fetch(
        `https://${projectId}.supabase.co/functions/v1/make-server-9e43db24/tournaments/${tournamentId}/matches/${selectedMatch.id}/result`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: publicAnonKey,
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ winnerId }),
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to submit result");
      }

      toast.success(data.message);
      setSelectedMatch(null);
      onUpdate();
    } catch (error: any) {
      console.error("Submit result error:", error);
      toast.error(error.message || "Failed to submit result");
    } finally {
      setSubmitting(false);
    }
  }

  function canVoteOnMatch(match: Match) {
    if (!user || !accessToken) return false;
    if (match.confirmed) return false;
    if (!match.player1 || !match.player2) return false;
    return match.player1.userId === user.id || match.player2.userId === user.id;
  }

  function getMatchesByRound(round: number): Match[] {
    return bracket.matches
      .filter((m) => m.round === round)
      .sort((a, b) => a.matchNumber - b.matchNumber);
  }

  function getRoundName(round: number): string {
    const totalRounds = bracket.numRounds;
    if (round === totalRounds) return "Final";
    if (round === totalRounds - 1) return "Semi-Finals";
    if (round === totalRounds - 2) return "Quarter-Finals";
    return `Round ${round}`;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Trophy className="w-6 h-6 text-yellow-500" />
          Tournament Bracket
        </CardTitle>
        <CardDescription>
          Click on a match to view details or submit results
        </CardDescription>
      </CardHeader>

      <CardContent>
        <div className="overflow-x-auto">
          <div className="inline-flex gap-8 min-w-full pb-4">
            {[...Array(bracket.numRounds)].map((_, roundIndex) => {
              const round = roundIndex + 1;
              const matches = getMatchesByRound(round);

              return (
                <div
                  key={round}
                  className="flex flex-col justify-around min-w-[280px]"
                >
                  <h3 className="text-center font-bold text-lg mb-4 sticky top-0 bg-white py-2 z-10">
                    {getRoundName(round)}
                  </h3>

                  <div
                    className="flex flex-col justify-around gap-4"
                    style={{
                      minHeight: `${matches.length * 120}px`,
                    }}
                  >
                    {matches.map((match) => (
                      <div key={match.id} className="relative">
                        <MatchCard
                          match={match}
                          canVote={canVoteOnMatch(match)}
                          onClick={() =>
                            canVoteOnMatch(match) && setSelectedMatch(match)
                          }
                          userVoted={
                            !!(
                              user &&
                              ((match.player1?.userId === user.id &&
                                match.player1Vote) ||
                                (match.player2?.userId === user.id &&
                                  match.player2Vote))
                            )
                          }
                        />

                        {/* Connector line to the next round */}
                        {round < bracket.numRounds && (
                          <div
                            className="absolute left-full top-1/2 w-8 h-0.5 bg-gray-300"
                            style={{
                              transform: "translateY(-50%)",
                            }}
                          ></div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Legend */}
        <div className="mt-6 pt-6 border-t flex flex-wrap gap-4 text-sm">
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 bg-green-100 border-2 border-green-500 rounded"></div>
            <span className="text-gray-600">Winner</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 bg-blue-50 border border-blue-300 rounded"></div>
            <span className="text-gray-600">Awaiting result</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 bg-gray-100 border border-gray-300 rounded"></div>
            <span className="text-gray-600">TBD</span>
          </div>
        </div>
      </CardContent>

      {/* Submit Result Dialog */}
      <Dialog
        open={!!selectedMatch}
        onOpenChange={() => setSelectedMatch(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Submit Match Result</DialogTitle>
            <DialogDescription>
              Select the winner of this match. Both players must agree for the
              result to be confirmed.
            </DialogDescription>
          </DialogHeader>

          {selectedMatch && (
            <form onSubmit={handleSubmitResult} className="space-y-4">
              <div className="bg-gray-50 p-4 rounded-lg">
                <p className="text-sm font-medium text-gray-600 mb-2">
                  Match Details
                </p>
                <div className="space-y-2">
                  <p className="font-medium">
                    {selectedMatch.player1?.userName || "TBD"}
                  </p>
                  <p className="text-center text-gray-400">vs</p>
                  <p className="font-medium">
                    {selectedMatch.player2?.userName || "TBD"}
                  </p>
                </div>
              </div>

              <RadioGroup name="winner" required>
                <div className="space-y-3">
                  {selectedMatch.player1 && (
                    <div className="flex items-center space-x-2 p-3 border rounded-lg hover:bg-gray-50 cursor-pointer">
                      <RadioGroupItem
                        value={selectedMatch.player1.userId}
                        id="player1"
                      />
                      <Label
                        htmlFor="player1"
                        className="flex-1 cursor-pointer"
                      >
                        {selectedMatch.player1.userName}
                        {selectedMatch.player1Vote && (
                          <Badge className="ml-2 bg-blue-100 text-blue-800">
                            Voted
                          </Badge>
                        )}
                      </Label>
                    </div>
                  )}

                  {selectedMatch.player2 && (
                    <div className="flex items-center space-x-2 p-3 border rounded-lg hover:bg-gray-50 cursor-pointer">
                      <RadioGroupItem
                        value={selectedMatch.player2.userId}
                        id="player2"
                      />
                      <Label
                        htmlFor="player2"
                        className="flex-1 cursor-pointer"
                      >
                        {selectedMatch.player2.userName}
                        {selectedMatch.player2Vote && (
                          <Badge className="ml-2 bg-blue-100 text-blue-800">
                            Voted
                          </Badge>
                        )}
                      </Label>
                    </div>
                  )}
                </div>
              </RadioGroup>

              {selectedMatch.player1Vote &&
                selectedMatch.player2Vote &&
                selectedMatch.player1Vote !== selectedMatch.player2Vote && (
                  <div className="bg-yellow-50 border border-yellow-200 p-3 rounded-lg text-sm text-yellow-800">
                    ⚠️ Previous votes conflicted. Please re-submit your vote.
                  </div>
                )}

              <div className="flex gap-2">
                <Button type="submit" disabled={submitting} className="flex-1">
                  {submitting && (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  )}
                  Submit Result
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedMatch(null)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

type MatchCardProps = {
  match: Match;
  canVote: boolean;
  onClick: () => void;
  userVoted: boolean;
};

function MatchCard({ match, canVote, onClick, userVoted }: MatchCardProps) {
  const isConfirmed = match.confirmed;
  const player1IsWinner = match.winner?.userId === match.player1?.userId;
  const player2IsWinner = match.winner?.userId === match.player2?.userId;

  return (
    <div
      className={`
        border rounded-lg overflow-hidden bg-white shadow-sm
        ${canVote ? "cursor-pointer hover:shadow-md hover:border-blue-400 transition-all" : ""}
        ${isConfirmed ? "border-green-500" : ""}
      `}
      onClick={onClick}
    >
      {/* Player 1 */}
      <div
        className={`
        p-3 border-b flex items-center justify-between
        ${player1IsWinner ? "bg-green-50 border-l-4 border-l-green-500" : ""}
        ${!match.player1 ? "bg-gray-50 text-gray-400" : ""}
      `}
      >
        <div className="flex-1 min-w-0">
          <p className="font-medium truncate">
            {match.player1?.userName || "TBD"}
          </p>
          {match.player1 && (
            <p className="text-xs text-gray-500">
              Rank #{match.player1.ranking}
            </p>
          )}
        </div>
        {player1IsWinner && (
          <CheckCircle className="w-5 h-5 text-green-600 ml-2 flex-shrink-0" />
        )}
      </div>

      {/* Player 2 */}
      <div
        className={`
        p-3 flex items-center justify-between
        ${player2IsWinner ? "bg-green-50 border-l-4 border-l-green-500" : ""}
        ${!match.player2 ? "bg-gray-50 text-gray-400" : ""}
      `}
      >
        <div className="flex-1 min-w-0">
          <p className="font-medium truncate">
            {match.player2?.userName || "TBD"}
          </p>
          {match.player2 && (
            <p className="text-xs text-gray-500">
              Rank #{match.player2.ranking}
            </p>
          )}
        </div>
        {player2IsWinner && (
          <CheckCircle className="w-5 h-5 text-green-600 ml-2 flex-shrink-0" />
        )}
      </div>

      {/* Status */}
      {canVote && !isConfirmed && (
        <div className="bg-blue-50 px-3 py-2 text-center">
          <p className="text-xs text-blue-700 font-medium">
            {userVoted ? "✓ Vote submitted" : "Click to submit result"}
          </p>
        </div>
      )}

      {isConfirmed && (
        <div className="bg-green-50 px-3 py-2 text-center">
          <p className="text-xs text-green-700 font-medium">
            ✓ Result confirmed
          </p>
        </div>
      )}
    </div>
  );
}
