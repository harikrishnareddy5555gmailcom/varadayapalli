import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Trash2, AlertTriangle, ShieldAlert, ArrowLeft, CheckCircle2, Loader2, Lock, Smartphone, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import { submitAccountDeletionRequest } from '@/services/accountDeletionService';
import { toast } from 'sonner';
import varadayapalliLogo from '@/assets/varadayapalli-logo.png';

export const PublicDeleteAccountPage: React.FC = () => {
  const { user, profile } = useAuth();
  const navigate = useNavigate();

  // State for authenticated deletion request
  const [confirmText, setConfirmText] = useState('');
  const [reasonText, setReasonText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deletedSuccess, setDeletedSuccess] = useState(false);

  // State for manual request fallback (unauthenticated)
  const [manualPhone, setManualPhone] = useState('');
  const [manualReason, setManualReason] = useState('');
  const [manualSubmitted, setManualSubmitted] = useState(false);

  const handleAuthenticatedDelete = async () => {
    if (!user) return;
    if (confirmText.trim().toLowerCase() !== 'delete') {
      toast.error('Please type "DELETE" to confirm your request.');
      return;
    }

    setDeleting(true);
    try {
      const result = await submitAccountDeletionRequest(reasonText.trim() || undefined);
      if (!result.success) {
        toast.error(result.error || 'Failed to submit deletion request.');
        setDeleting(false);
        return;
      }

      toast.success(result.message || 'Deletion request submitted for Super Admin review.');
      setDeletedSuccess(true);
    } catch (err) {
      toast.error('An unexpected error occurred while requesting account deletion.');
    } finally {
      setDeleting(false);
    }
  };

  const handleManualRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualPhone || manualPhone.trim().length < 10) {
      toast.error('Please enter a valid 10-digit registered mobile number.');
      return;
    }

    // Prepare mailto link with prefilled deletion request
    const subject = encodeURIComponent(`Account Deletion Request - ${manualPhone}`);
    const body = encodeURIComponent(
      `Hello Village Connect Hub Admin,\n\nI am requesting permanent deletion of my Village Connect Hub account and associated data.\n\nRegistered Phone: ${manualPhone}\nReason: ${manualReason || 'Not specified'}\n\nThank you.`
    );
    window.location.href = `mailto:harikrishnareddy5555@gmail.com?subject=${subject}&body=${body}`;
    setManualSubmitted(true);
    toast.success('Deletion request draft created. Please send the email to complete verification.');
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Header */}
      <header className="border-b border-border bg-card/60 backdrop-blur sticky top-0 z-20">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link to="/feed" className="flex items-center gap-2 group">
              <img src={varadayapalliLogo} alt="Village Connect Hub" className="w-8 h-8 rounded-lg object-contain" />
              <div className="flex flex-col">
                <span className="font-bold text-base leading-tight group-hover:text-primary transition-colors">Village Connect Hub</span>
                <span className="text-[10px] text-muted-foreground">Account Deletion Portal</span>
              </div>
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm" className="gap-1.5 text-xs">
              <Link to="/feed">
                <ArrowLeft size={14} />
                Back to App
              </Link>
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-3xl w-full mx-auto px-4 py-8 space-y-8">
        {/* Title */}
        <div className="text-center space-y-3 pb-6 border-b border-border">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-destructive/10 text-destructive text-xs font-semibold">
            <Trash2 size={14} />
            <span>Permanent Account & Data Deletion</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Delete Your Village Connect Account</h1>
          <p className="text-sm text-muted-foreground max-w-xl mx-auto">
            Under Google Play and privacy guidelines, you have the right to request permanent deletion of your account and personal data at any time.
          </p>
        </div>

        {/* What Happens During Deletion */}
        <div className="p-5 rounded-2xl border border-border bg-card space-y-4">
          <h2 className="text-base font-bold flex items-center gap-2 text-foreground">
            <ShieldAlert size={18} className="text-amber-500" />
            What Data is Deleted?
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 text-xs text-muted-foreground">
            <div className="p-3 rounded-lg bg-muted/50 border border-border space-y-1">
              <strong className="text-foreground block font-medium">✓ Permanently Deleted:</strong>
              <ul className="list-disc list-inside space-y-1">
                <li>Your profile (name, phone number, bio, avatar)</li>
                <li>Your login credentials and authentication sessions</li>
                <li>Your push notification registration tokens</li>
                <li>Your community posts, comments, and reactions</li>
                <li>Your uploaded images and voice recordings</li>
              </ul>
            </div>
            <div className="p-3 rounded-lg bg-muted/50 border border-border space-y-1">
              <strong className="text-foreground block font-medium">⚠️ Retained for Legal Compliance:</strong>
              <ul className="list-disc list-inside space-y-1">
                <li>Village development financial ledgers (donation totals are preserved for civic audit compliance, with donor identity anonymized)</li>
                <li>Public project expenditure records</li>
              </ul>
            </div>
          </div>
        </div>

        {/* Deletion Methods */}
        <div className="space-y-6">
          {/* Method 1: In-App Deletion */}
          <div className="p-5 rounded-2xl border border-border bg-card space-y-3">
            <h2 className="text-base font-bold flex items-center gap-2 text-foreground">
              <Smartphone size={18} className="text-primary" />
              Method 1: In-App Deletion Request (Recommended)
            </h2>
            <p className="text-xs text-muted-foreground leading-relaxed">
              If you have the Village Connect Hub Android app installed on your phone:
            </p>
            <ol className="list-decimal list-inside text-xs text-muted-foreground space-y-1.5 pl-1">
              <li>Open the <strong>Village Connect Hub</strong> app on your device.</li>
              <li>Tap on <strong>Profile</strong> in the bottom navigation.</li>
              <li>Scroll down to the <strong>Account Actions &amp; Danger Zone</strong> section.</li>
              <li>Tap <strong>Request Account Deletion</strong>, enter an optional reason, and confirm with your password or confirmation text.</li>
              <li>Your request is immediately logged for Super Admin verification and safe permanent removal.</li>
            </ol>
          </div>

          {/* Method 2: Self-Service Web Deletion Request (When Signed In) */}
          {user ? (
            <div className="p-5 rounded-2xl border-2 border-destructive/30 bg-destructive/5 space-y-4">
              <div className="flex items-center gap-2 text-destructive font-bold text-base">
                <AlertTriangle size={18} />
                <span>Method 2: Submit Deletion Request (Currently Signed In)</span>
              </div>
              <p className="text-xs text-muted-foreground">
                You are currently signed in as <strong>{profile?.full_name || 'Village Member'}</strong> ({profile?.mobile_number || user.email}).
              </p>

              {deletedSuccess ? (
                <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs space-y-2">
                  <p className="font-bold flex items-center gap-1.5">
                    <CheckCircle2 size={16} />
                    Deletion Request Submitted Successfully
                  </p>
                  <p>Your request has been submitted to the Super Admin review queue. Your account and personal data will be permanently deleted once reviewed.</p>
                  <p className="text-[11px] text-muted-foreground">You can check or cancel your request at any time from your Profile page in the app.</p>
                  <Button asChild size="sm" variant="outline" className="mt-2 text-xs">
                    <Link to="/feed">Return to App</Link>
                  </Button>
                </div>
              ) : (
                <div className="space-y-3 pt-2">
                  <div className="space-y-1">
                    <Label htmlFor="req-reason" className="text-xs font-semibold">Reason for deletion (Optional):</Label>
                    <Input
                      id="req-reason"
                      type="text"
                      placeholder="e.g. Relocated to another village"
                      value={reasonText}
                      onChange={(e) => setReasonText(e.target.value)}
                      className="max-w-md text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="confirm-delete" className="text-xs font-semibold">
                      Type <code className="bg-destructive/20 text-destructive px-1.5 py-0.5 rounded font-bold">DELETE</code> below to confirm:
                    </Label>
                    <Input
                      id="confirm-delete"
                      type="text"
                      placeholder="Type DELETE"
                      value={confirmText}
                      onChange={(e) => setConfirmText(e.target.value)}
                      className="max-w-xs text-xs font-mono"
                    />
                  </div>
                  <div className="flex gap-2 pt-2">
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={handleAuthenticatedDelete}
                      disabled={deleting || confirmText.trim().toLowerCase() !== 'delete'}
                      className="gap-2 text-xs"
                    >
                      {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                      Submit Account Deletion Request
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Method 2 Fallback: Sign In or Submit Request */
            <div className="p-5 rounded-2xl border border-border bg-card space-y-4">
              <h2 className="text-base font-bold flex items-center gap-2 text-foreground">
                <Lock size={18} className="text-primary" />
                Method 2: Web Self-Service
              </h2>
              <p className="text-xs text-muted-foreground">
                If you know your login credentials, sign in to delete your account instantly:
              </p>
              <div>
                <Button asChild variant="outline" size="sm" className="gap-2 text-xs">
                  <Link to="/login">
                    <ExternalLink size={14} />
                    Sign In to Delete Account
                  </Link>
                </Button>
              </div>

              <div className="pt-4 border-t border-border space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Method 3: Submit Manual Deletion Request
                </h3>
                <p className="text-xs text-muted-foreground">
                  If you cannot sign in or no longer have access to the app, submit your registered mobile number below to request manual account deletion:
                </p>
                <form onSubmit={handleManualRequest} className="space-y-3 max-w-sm">
                  <div className="space-y-1">
                    <Label htmlFor="phone" className="text-xs font-semibold">Registered 10-Digit Mobile Number</Label>
                    <Input
                      id="phone"
                      type="tel"
                      placeholder="e.g. 9876543210"
                      value={manualPhone}
                      onChange={(e) => setManualPhone(e.target.value)}
                      maxLength={10}
                      className="text-xs"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="reason" className="text-xs font-semibold">Reason (Optional)</Label>
                    <Input
                      id="reason"
                      type="text"
                      placeholder="e.g. Moving out of village"
                      value={manualReason}
                      onChange={(e) => setManualReason(e.target.value)}
                      className="text-xs"
                    />
                  </div>
                  <Button type="submit" variant="secondary" size="sm" className="gap-2 text-xs">
                    <Trash2 size={14} />
                    Submit Deletion Email Request
                  </Button>
                </form>
                {manualSubmitted && (
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                    ✓ Deletion email request prepared. Please send the message to complete verification.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Support Footer Note */}
        <div className="p-4 rounded-xl border border-border bg-card text-xs text-muted-foreground space-y-1 text-center">
          <p>Need help? Contact Varadayapalli Grama Panchayat Administration at</p>
          <p><code className="text-foreground font-mono bg-muted px-2 py-0.5 rounded">harikrishnareddy5555@gmail.com</code></p>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-border py-6 text-center text-xs text-muted-foreground">
        <div className="max-w-4xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>© 2026 Village Connect Hub • Varadayapalli</span>
          <div className="flex items-center gap-4">
            <Link to="/privacy" className="hover:text-foreground transition-colors font-medium">Privacy Policy</Link>
            <span>•</span>
            <Link to="/delete-account" className="hover:text-foreground transition-colors font-medium">Delete Account</Link>
            <span>•</span>
            <Link to="/feed" className="hover:text-foreground transition-colors font-medium">App Feed</Link>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default PublicDeleteAccountPage;
