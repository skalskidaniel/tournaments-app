import { FormEvent, useEffect, useState } from "react";
import { supabase } from "../utils/supabase/client";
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
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

type ResetPasswordPageProps = {
  onSuccess: (accessToken: string) => void;
  onCancel?: () => void;
};

export function ResetPasswordPage({
  onSuccess,
  onCancel,
}: ResetPasswordPageProps) {
  const [loading, setLoading] = useState(false);
  const [hasSession, setHasSession] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function check() {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!cancelled) {
        setHasSession(Boolean(session));
      }
    }

    check();

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSetPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);

    const formData = new FormData(e.currentTarget);
    const password = String(formData.get("password") || "");
    const confirmPassword = String(formData.get("confirmPassword") || "");

    if (!password || password.length < 6) {
      toast.error("Password must be at least 6 characters");
      setLoading(false);
      return;
    }

    if (password !== confirmPassword) {
      toast.error("Passwords do not match");
      setLoading(false);
      return;
    }

    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;

      const {
        data: { session },
      } = await supabase.auth.getSession();

      toast.success("Password updated successfully!");

      if (session?.access_token) {
        onSuccess(session.access_token);
      } else {
        toast.success("Please login with your new password.");
        onCancel?.();
      }
    } catch (error: any) {
      console.error("Reset password error:", error);
      toast.error(error?.message || "Failed to update password");
    } finally {
      setLoading(false);
    }
  }

  if (hasSession === false) {
    return (
      <div className="max-w-md mx-auto mt-8">
        <Card>
          <CardHeader>
            <CardTitle>Reset Password</CardTitle>
            <CardDescription>
              Open the password reset link from your email to continue.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {onCancel && (
              <Button variant="outline" onClick={onCancel} className="w-full">
                Back
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto mt-8">
      <Card>
        <CardHeader>
          <CardTitle>Set New Password</CardTitle>
          <CardDescription>Choose a strong new password.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSetPassword} className="space-y-4">
            <div>
              <Label htmlFor="new-password">New password</Label>
              <Input
                id="new-password"
                name="password"
                type="password"
                placeholder="••••••••"
                required
              />
            </div>

            <div>
              <Label htmlFor="confirm-new-password">Confirm new password</Label>
              <Input
                id="confirm-new-password"
                name="confirmPassword"
                type="password"
                placeholder="••••••••"
                required
              />
            </div>

            <div className="flex gap-2">
              <Button type="submit" disabled={loading} className="flex-1">
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Update password
              </Button>
              {onCancel && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={onCancel}
                  disabled={loading}
                >
                  Cancel
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
