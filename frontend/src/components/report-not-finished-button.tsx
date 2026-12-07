'use client';

import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api-client';
import { createReport, fetchMyReport } from '@/lib/reports-api';
import { useCurrentUser } from '@/lib/use-current-user';
import { ConfirmModal } from '@/components/confirm-modal';
import { LoginModal } from '@/components/login-modal';
import { Button } from '@/components/ui';

/**
 * Ticket 127: "Report not finished" on the series detail page. Login is
 * required — guests get the login prompt (same rule as watchlist/watched).
 * One report per user per series; the button turns into a disabled
 * "Reported" state once filed.
 */
export function ReportNotFinishedButton({ tmdbId }: { tmdbId: number }) {
  const { user, loading } = useCurrentUser();
  const [reported, setReported] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginMounted, setLoginMounted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      return;
    }

    let cancelled = false;

    fetchMyReport(tmdbId)
      .then((result) => {
        if (!cancelled) {
          setReported(result.reported);
        }
      })
      .catch(() => {
        // Not knowing the state yet is fine — the button stays usable and
        // the server answers "already-reported" on a duplicate.
      });

    return () => {
      cancelled = true;
    };
  }, [user, tmdbId]);

  // A guest must always reach the login prompt, even if an earlier
  // signed-in state left `reported` set.
  const isReported = user !== null && reported;

  function handleClick() {
    if (loading || busy || isReported) {
      return;
    }

    if (!user) {
      setLoginMounted(true);
      setLoginOpen(true);
      return;
    }

    setError(null);
    setConfirmOpen(true);
  }

  async function handleConfirm() {
    setBusy(true);
    setError(null);

    try {
      const result = await createReport(tmdbId);
      setConfirmOpen(false);
      setReported(true);
      setNotice(
        result.outcome === 'already-reported'
          ? 'You already reported this series.'
          : "Thanks — we'll check it.",
      );
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        setConfirmOpen(false);
        setLoginMounted(true);
        setLoginOpen(true);
        return;
      }

      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Could not send the report. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="mt-6">
        <Button
          variant="ghost"
          size="md"
          type="button"
          onClick={handleClick}
          disabled={loading || busy || isReported}
        >
          {isReported
            ? "Reported — thanks, we're checking it"
            : 'Report not finished'}
        </Button>
        {notice ? (
          <p className="mt-2 text-sm text-emerald-300" role="status">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p className="mt-2 text-sm text-red-300" role="alert">
            {error}
          </p>
        ) : null}
      </div>

      <ConfirmModal
        open={confirmOpen}
        title="Report not finished"
        message="This series is still running? We'll check it."
        confirmLabel="Report"
        tone="primary"
        busy={busy}
        onConfirm={() => void handleConfirm()}
        onCancel={() => setConfirmOpen(false)}
      />

      {loginMounted ? (
        <LoginModal
          open={loginOpen}
          onClose={() => setLoginOpen(false)}
          title="Log in to report"
          description="Reports are saved to your account. Log in or create an account to report a series."
        />
      ) : null}
    </>
  );
}
