import React, { useState } from 'react';
import { Flag, AlertTriangle, CheckCircle, ShieldAlert, Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { useOverlayBackNavigation } from '@/hooks/useOverlayBackNavigation';
import {
  submitContentReport,
  ReportContentType,
  ReportReason,
  REPORT_REASONS_MAP,
} from '@/services/reportService';

interface ReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  contentType: ReportContentType;
  contentId: string;
  contentSnippet?: string;
  reportedUserId?: string | null;
  villageId?: string | null;
  onReportSubmitted?: () => void;
}

export const ReportModal: React.FC<ReportModalProps> = ({
  isOpen,
  onClose,
  contentType,
  contentId,
  contentSnippet,
  reportedUserId,
  villageId,
  onReportSubmitted,
}) => {
  useOverlayBackNavigation(isOpen, onClose);

  const [selectedReason, setSelectedReason] = useState<ReportReason>('spam');
  const [details, setDetails] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReason) {
      toast.error('Please select a reason for reporting');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await submitContentReport({
        contentType,
        contentId,
        reportedUserId,
        villageId,
        reason: selectedReason,
        details: details.trim() || undefined,
      });

      if (res.success) {
        setIsSuccess(true);
        toast.success(res.message || 'Report submitted successfully');
        onReportSubmitted?.();
        setTimeout(() => {
          setIsSuccess(false);
          setDetails('');
          onClose();
        }, 1200);
      } else {
        toast.error(res.error || 'Failed to submit report. Please try again.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'An unexpected error occurred');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    if (!isSubmitting) {
      setIsSuccess(false);
      setDetails('');
      onClose();
    }
  };

  const contentTypeLabel =
    contentType === 'discussion_reply'
      ? 'Reply'
      : contentType.charAt(0).toUpperCase() + contentType.slice(1);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => (!open ? handleClose() : null)}>
      <DialogContent className="max-w-md w-[92vw] sm:w-full p-5 rounded-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader className="pb-2 text-left">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400">
              <Flag className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Report {contentTypeLabel}
              </DialogTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Help keep our village community respectful, safe, and trustworthy.
              </p>
            </div>
          </div>
        </DialogHeader>

        {isSuccess ? (
          <div className="py-8 text-center space-y-3">
            <CheckCircle className="w-12 h-12 text-emerald-500 mx-auto animate-in zoom-in-50" />
            <p className="font-semibold text-slate-800 dark:text-slate-200">
              Report Received
            </p>
            <p className="text-xs text-muted-foreground max-w-xs mx-auto">
              Our village moderators will review this content according to community guidelines.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 pt-1">
            {contentSnippet && (
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 max-h-20 overflow-hidden text-ellipsis italic">
                "{contentSnippet.length > 140 ? contentSnippet.slice(0, 140) + '…' : contentSnippet}"
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Reason for reporting <span className="text-red-500">*</span>
              </label>
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {(Object.entries(REPORT_REASONS_MAP) as [ReportReason, string][]).map(
                  ([reasonKey, reasonText]) => (
                    <label
                      key={reasonKey}
                      className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                        selectedReason === reasonKey
                          ? 'border-red-500 bg-red-50/50 text-red-900 dark:bg-red-950/30 dark:text-red-200 dark:border-red-600'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <input
                        type="radio"
                        name="reportReason"
                        value={reasonKey}
                        checked={selectedReason === reasonKey}
                        onChange={() => setSelectedReason(reasonKey)}
                        className="mt-0.5 text-red-600 focus:ring-red-500"
                      />
                      <span className="leading-snug">{reasonText}</span>
                    </label>
                  )
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Additional Details (Optional)
              </label>
              <textarea
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                rows={3}
                maxLength={500}
                placeholder="Provide any relevant context for the moderation team..."
                className="w-full text-xs p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-500"
              />
              <div className="text-[10px] text-right text-muted-foreground">
                {details.length}/500
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>
                Reports are confidential. False or malicious reports violate village community terms.
              </span>
            </div>

            <div className="flex gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
                disabled={isSubmitting}
                className="flex-1 text-xs h-10 rounded-xl"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting}
                className="flex-1 text-xs h-10 rounded-xl bg-red-600 hover:bg-red-700 text-white"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    Submitting...
                  </>
                ) : (
                  'Submit Report'
                )}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
};
