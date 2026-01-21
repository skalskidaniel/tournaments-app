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

const ROUND_WIDTH_PX = 280;
const ROUND_GAP_PX = 32;
const CARD_WIDTH_PX = 260;
const CARD_HEIGHT_PX = 140;
const CARD_GAP_Y_PX = 32;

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

  const rounds = [...Array(bracket.numRounds)].map((_, i) => i + 1);
  const matchesByRound: Record<number, Match[]> = Object.fromEntries(
    rounds.map((round) => [round, getMatchesByRound(round)]),
  );

  const round1Count = matchesByRound[1]?.length ?? 0;
  const stepY = CARD_HEIGHT_PX + CARD_GAP_Y_PX;
  const bracketHeightPx =
    round1Count <= 0
      ? CARD_HEIGHT_PX
      : round1Count * CARD_HEIGHT_PX + (round1Count - 1) * CARD_GAP_Y_PX;
  const canvasWidthPx =
    bracket.numRounds * ROUND_WIDTH_PX +
    Math.max(0, bracket.numRounds - 1) * ROUND_GAP_PX;
  const cardLeftOffsetPx = (ROUND_WIDTH_PX - CARD_WIDTH_PX) / 2;

  // Compute deterministic Y-centers for each match in each round so the bracket
  // aligns regardless of content differences (completed vs pending matches).
  const centersByRound: Record<number, number[]> = {};
  centersByRound[1] = Array.from({ length: round1Count }, (_, i) => {
    return i * stepY + CARD_HEIGHT_PX / 2;
  });

  for (let round = 2; round <= bracket.numRounds; round++) {
    const prev = centersByRound[round - 1] ?? [];
    const count = matchesByRound[round]?.length ?? 0;
    centersByRound[round] = Array.from({ length: count }, (_, i) => {
      const a = prev[i * 2];
      const b = prev[i * 2 + 1];
      if (typeof a === "number" && typeof b === "number") return (a + b) / 2;
      if (typeof a === "number") return a;
      if (typeof b === "number") return b;
      return CARD_HEIGHT_PX / 2;
    });
  }

  // Map child match id -> parent match id (next round match).
  const childToParent = new Map<string, string>();
  for (const match of bracket.matches) {
    if (match.feedsFrom && match.feedsFrom.length) {
      for (const childId of match.feedsFrom) {
        childToParent.set(childId, match.id);
      }
    }
  }

  // Record geometry for drawing connectors.
  const matchGeometry = new Map<
    string,
    {
      roundIndex: number;
      centerY: number;
      cardLeftX: number;
      cardRightX: number;
    }
  >();
  for (let roundIndex = 0; roundIndex < bracket.numRounds; roundIndex++) {
    const round = roundIndex + 1;
    const matches = matchesByRound[round] ?? [];
    const centers = centersByRound[round] ?? [];
    const columnX = roundIndex * (ROUND_WIDTH_PX + ROUND_GAP_PX);
    const cardLeftX = columnX + cardLeftOffsetPx;
    const cardRightX = cardLeftX + CARD_WIDTH_PX;

    matches.forEach((m, i) => {
      const centerY = centers[i] ?? CARD_HEIGHT_PX / 2;
      matchGeometry.set(m.id, { roundIndex, centerY, cardLeftX, cardRightX });
    });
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
          <div className="inline-block min-w-max pb-4">
            {/* Round headers */}
            <div
              className="flex"
              style={{ gap: `${ROUND_GAP_PX}px`, width: `${canvasWidthPx}px` }}
            >
              {rounds.map((round) => (
                <div
                  key={round}
                  style={{ width: `${ROUND_WIDTH_PX}px` }}
                  className="flex-shrink-0"
                >
                  <h3 className="text-center font-bold text-lg mb-4 sticky top-0 bg-white py-2 z-10">
                    {getRoundName(round)}
                  </h3>
                </div>
              ))}
            </div>

            {/* Bracket canvas (cards + connectors) */}
            <div
              className="relative"
              style={{
                width: `${canvasWidthPx}px`,
                height: `${bracketHeightPx}px`,
              }}
            >
              <svg
                width={canvasWidthPx}
                height={bracketHeightPx}
                className="absolute inset-0 pointer-events-none"
              >
                {Array.from(matchGeometry.entries()).map(([childId, geom]) => {
                  const parentId = childToParent.get(childId);
                  if (!parentId) return null;
                  const parentGeom = matchGeometry.get(parentId);
                  if (!parentGeom) return null;
                  if (geom.roundIndex >= parentGeom.roundIndex) return null;

                  const x1 = geom.cardRightX;
                  const y1 = geom.centerY;
                  const x2 = parentGeom.cardLeftX;
                  const y2 = parentGeom.centerY;
                  const midX = (x1 + x2) / 2;
                  const d = `M ${x1} ${y1} H ${midX} V ${y2} H ${x2}`;

                  return (
                    <path
                      key={`${childId}->${parentId}`}
                      d={d}
                      stroke="#d1d5db"
                      strokeWidth={2}
                      fill="none"
                    />
                  );
                })}
              </svg>

              <div
                className="absolute inset-0 flex"
                style={{ gap: `${ROUND_GAP_PX}px` }}
              >
                {rounds.map((round, roundIndex) => {
                  const matches = matchesByRound[round] ?? [];
                  const centers = centersByRound[round] ?? [];
                  return (
                    <div
                      key={round}
                      className="relative flex-shrink-0"
                      style={{ width: `${ROUND_WIDTH_PX}px` }}
                    >
                      {matches.map((match, i) => {
                        const centerY = centers[i] ?? CARD_HEIGHT_PX / 2;
                        const topPx = Math.max(0, centerY - CARD_HEIGHT_PX / 2);
                        return (
                          <div
                            key={match.id}
                            className="absolute z-10"
                            style={{
                              top: `${topPx}px`,
                              left: `${cardLeftOffsetPx}px`,
                              width: `${CARD_WIDTH_PX}px`,
                            }}
                          >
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
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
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

  const hasBothPlayers = !!match.player1 && !!match.player2;
  const hasAnyPlayer = !!match.player1 || !!match.player2;

  const status = (() => {
    if (isConfirmed) {
      return { kind: "confirmed" as const, text: "✓ Result confirmed" };
    }
    if (!hasAnyPlayer) {
      return { kind: "tbd" as const, text: "TBD" };
    }
    if (!hasBothPlayers) {
      return { kind: "tbd" as const, text: "Waiting for opponent" };
    }
    if (canVote) {
      return {
        kind: "canVote" as const,
        text: userVoted ? "✓ Vote submitted" : "Click to submit result",
      };
    }
    return { kind: "pending" as const, text: "Awaiting result" };
  })();

  return (
    <div
      className={`
        border rounded-lg overflow-hidden bg-white shadow-sm flex flex-col
        ${canVote ? "cursor-pointer hover:shadow-md hover:border-blue-400 transition-all" : ""}
        ${isConfirmed ? "border-green-500" : ""}
      `}
      style={{ width: `${CARD_WIDTH_PX}px`, height: `${CARD_HEIGHT_PX}px` }}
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
        p-3 flex items-center justify-between flex-1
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

      {/* Status (always present to keep card height stable) */}
      <div
        className={
          status.kind === "confirmed"
            ? "bg-green-50 px-3 py-2 text-center"
            : status.kind === "canVote"
              ? "bg-blue-50 px-3 py-2 text-center"
              : status.kind === "pending"
                ? "bg-blue-50 px-3 py-2 text-center"
                : "bg-gray-50 px-3 py-2 text-center"
        }
      >
        <p
          className={
            status.kind === "confirmed"
              ? "text-xs text-green-700 font-medium"
              : status.kind === "canVote" || status.kind === "pending"
                ? "text-xs text-blue-700 font-medium"
                : "text-xs text-gray-500 font-medium"
          }
        >
          {status.text}
        </p>
      </div>
    </div>
  );
}
