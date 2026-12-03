import { useState, useEffect, useRef } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import {
  ClipboardList,
  FileSpreadsheet,
  Wrench,
  PackageCheck,
  ReceiptText,
  MessageCircle,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';
import Button from '@/components/ui/Button';
import InspectionStep from './jobs/InspectionStep';
import EstimateStep from './jobs/EstimateStep';
import JobSheetStep from './jobs/JobSheetStep';
import ChalanStep from './jobs/ChalanStep';
import InvoiceStep from './jobs/InvoiceStep';
import { createWhatsAppDataTab } from './whatsapp/WhatsAppDataTab';
import useJobsStore, { initializeDefaultJob } from '@/store/jobsStore';
import { motion } from 'framer-motion';
import headCache, { JOB_FLOW_NAV_STATE } from '@/utils/headCacheManager';

const JobsWhatsAppDataTab = createWhatsAppDataTab('Jobs', 'Jobs');

/** Job-flow steps only (Next/Prev). WhatsApp Data is a side tab after Invoice. */
const FLOW_STEP_COUNT = 5;

const steps = [
  { id: 'inspection', name: 'Vehicle Inspection', short: 'Inspect', icon: ClipboardList, component: InspectionStep },
  { id: 'estimate', name: 'Estimate', short: 'Estimate', icon: FileSpreadsheet, component: EstimateStep },
  { id: 'jobsheet', name: 'Job Sheet', short: 'Job', icon: Wrench, component: JobSheetStep },
  { id: 'chalan', name: 'Labour Bill', short: 'Bill', icon: PackageCheck, component: ChalanStep },
  { id: 'invoice', name: 'Invoice', short: 'Invoice', icon: ReceiptText, component: InvoiceStep },
  { id: 'whatsapp-data', name: 'Source Data', short: 'Src', icon: MessageCircle, component: JobsWhatsAppDataTab, flow: false },
];

const Jobs = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const [currentStep, setCurrentStep] = useState(() => {
    const idx = steps.findIndex((s) => s.id === searchParams.get('step'));
    return idx >= 0 ? idx : 0;
  });
  const [onNextCallback, setOnNextCallback] = useState(null);
  const [nextBusy, setNextBusy] = useState(false);
  // Direct tab open: unmount the old step, wipe drafts, then mount the new step blank
  const [resettingStep, setResettingStep] = useState(false);
  const [freshNonce, setFreshNonce] = useState(0);
  const jobs = useJobsStore((state) => state.jobs);
  const stepRailRef = useRef(null);
  const handledLocationKey = useRef(location.key);

  const didOpenSession = useRef(false);
  if (!didOpenSession.current) {
    didOpenSession.current = true;
    headCache.openJobFlow({ entryKey: location.key, carry: !!location.state?.jobFlow });
  }

  useEffect(() => () => headCache.closeJobFlow(), []);

  const activeJobId = Object.keys(jobs)[0];

  useEffect(() => {
    initializeDefaultJob();
  }, []);

  // Ensure a session shell job always exists so steps are usable
  useEffect(() => {
    if (activeJobId) return undefined;
    let cancelled = false;
    (async () => {
      try {
        await useJobsStore.getState().ensureSessionJob();
      } catch (e) {
        console.warn('ensureSessionJob failed', e);
      }
      if (cancelled) return;
    })();
    return () => {
      cancelled = true;
    };
  }, [activeJobId]);

  useEffect(() => {
    if (handledLocationKey.current === location.key) return;
    handledLocationKey.current = location.key;
    const stepParam = searchParams.get('step');
    const stepIndex = steps.findIndex((s) => s.id === stepParam);
    setCurrentStep(stepIndex >= 0 ? stepIndex : 0);
    setOnNextCallback(null);
    // Lead → Estimate: remount step so jobsContext autofill applies, without wiping drafts
    if (location.state?.leadPrefill) {
      setFreshNonce((n) => n + 1);
    } else if (!location.state?.jobFlow) {
      setResettingStep(true);
    }
  }, [location.key]);

  useEffect(() => {
    if (!resettingStep) return;
    headCache.clearJobDrafts();
    setFreshNonce((n) => n + 1);
    setResettingStep(false);
  }, [resettingStep]);

  useEffect(() => {
    const rail = stepRailRef.current;
    if (!rail) return;
    const chip = rail.querySelector(`[data-step-idx="${currentStep}"]`);
    chip?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [currentStep]);

  /** Next / Prev — carry drafts forward. */
  const navigateToStep = (index) => {
    headCache.markJobFlowResume();
    setSearchParams({ step: steps[index].id }, { state: JOB_FLOW_NAV_STATE });
  };

  /** Direct tab click — open the step blank. */
  const openStepFresh = (index) => {
    if (index === currentStep) return;
    setSearchParams({ step: steps[index].id });
  };

  const registerOnNext = (callback) => {
    setOnNextCallback(() => callback);
  };

  const handleNext = async () => {
    if (currentStep >= FLOW_STEP_COUNT - 1 || nextBusy) return;
    const target = currentStep + 1;
    setNextBusy(true);
    headCache.markJobFlowResume();

    try {
      await headCache.runStepSave(
        async () => {
          if (typeof onNextCallback === 'function') {
            await onNextCallback();
          }
        },
        { timeoutMs: 6000 }
      );
    } catch (error) {
      console.error('Error in onNext callback:', error);
      if (error?.code === 'STEP_VALIDATION') {
        setNextBusy(false);
        return;
      }
    }

    navigateToStep(target);
    setNextBusy(false);
  };

  const handlePrev = () => {
    if (currentStep > 0) {
      headCache.markJobFlowResume();
      navigateToStep(currentStep - 1);
    }
  };

  const ActiveComponent = steps[currentStep].component;
  const isWhatsAppStep = steps[currentStep]?.flow === false;
  const flowProgressIndex = Math.min(currentStep, FLOW_STEP_COUNT - 1);
  const progressPct = ((flowProgressIndex + 1) / FLOW_STEP_COUNT) * 100;
  const canGoNextInFlow = currentStep < FLOW_STEP_COUNT - 1;

  if (!activeJobId) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-4 px-4">
        <p className="text-gray-500 dark:text-dark-text-secondary text-center">Preparing job flow…</p>
        <Button
          onClick={async () => {
            try {
              await useJobsStore.getState().ensureSessionJob();
              setSearchParams({ step: 'inspection' });
            } catch (error) {
              console.error('Error creating new job:', error);
            }
          }}
          className="bg-brand-red text-white min-h-[48px] w-full max-w-xs text-base"
        >
          Start Job Flow
        </Button>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="jobs-quick-shell bg-white dark:bg-dark-card sm:rounded-xl sm:shadow-card dark:sm:shadow-dark-card sm:border sm:border-gray-100 dark:sm:border-gray-700
        -mx-3 sm:mx-0 p-0 sm:p-6 space-y-0 sm:space-y-6
        pb-[calc(7.5rem+env(safe-area-inset-bottom,0px))] md:pb-0"
    >
      {/* Sticky mobile header: progress + step rail */}
      <div className="sticky top-0 z-20 bg-white/95 dark:bg-dark-card/95 backdrop-blur-md border-b border-gray-100 dark:border-gray-700 sm:static sm:bg-transparent sm:backdrop-blur-none sm:border-0">
        <div className="px-3 pt-3 sm:px-0 sm:pt-0">
          <div className="flex items-center justify-between mb-2 sm:mb-4">
            <div>
              <p className="text-[10px] uppercase tracking-wider font-bold text-brand-red sm:hidden">
                Quick Job Flow
              </p>
              <h2 className="text-base sm:text-lg font-bold text-brand-dark dark:text-dark-text">
                {steps[currentStep].name}
              </h2>
            </div>
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 tabular-nums">
              {isWhatsAppStep ? 'WA' : `${flowProgressIndex + 1}/${FLOW_STEP_COUNT}`}
            </span>
          </div>

          {/* Thin progress bar — mobile */}
          <div className="h-1 rounded-full bg-gray-100 dark:bg-gray-800 mb-3 overflow-hidden sm:hidden">
            <motion.div
              className="h-full bg-brand-red rounded-full"
              initial={false}
              animate={{ width: `${progressPct}%` }}
              transition={{ type: 'spring', stiffness: 280, damping: 28 }}
            />
          </div>

          {/* Mobile: icon-only horizontal rail */}
          <nav aria-label="Job steps" className="sm:hidden -mx-1 mb-3">
            <ol
              ref={stepRailRef}
              className="flex gap-2 overflow-x-auto px-1 pb-1 snap-x snap-mandatory scrollbar-none"
            >
              {steps.map((step, stepIdx) => {
                const isSideTab = step.flow === false;
                const isCompleted = !isSideTab && stepIdx < Math.min(currentStep, FLOW_STEP_COUNT);
                const isCurrent = stepIdx === currentStep;
                return (
                  <li key={step.id} className="snap-center shrink-0">
                    <button
                      type="button"
                      data-step-idx={stepIdx}
                      onClick={() => openStepFresh(stepIdx)}
                      className={`flex flex-col items-center justify-center w-[4.25rem] h-[4.25rem] rounded-2xl border touch-manipulation transition-all active:scale-95
                        ${isCurrent ? 'bg-brand-red text-white border-brand-red shadow-md' : ''}
                        ${isCompleted && !isCurrent ? 'bg-red-50 text-brand-red border-red-200 dark:bg-red-950/40 dark:border-red-800' : ''}
                        ${!isCurrent && !isCompleted && !isSideTab ? 'bg-gray-50 text-gray-400 border-gray-200 dark:bg-gray-900 dark:border-gray-700' : ''}
                        ${!isCurrent && isSideTab ? 'bg-emerald-50 text-emerald-600 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-400' : ''}
                      `}
                    >
                      <step.icon className="h-5 w-5 mb-1" />
                      <span className="text-[10px] font-bold leading-tight">{step.short}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>

          {/* Desktop: full named pills */}
          <nav aria-label="Progress" className="hidden sm:block border-b dark:border-gray-700 pb-4">
            <ol role="list" className="flex flex-wrap gap-2">
              {steps.map((step, stepIdx) => {
                const isSideTab = step.flow === false;
                const isCompleted = !isSideTab && stepIdx < Math.min(currentStep, FLOW_STEP_COUNT);
                const isCurrent = stepIdx === currentStep;
                const isFuture = !isSideTab && stepIdx > currentStep;
                return (
                  <li key={step.name} className="flex items-center gap-2">
                    {isSideTab && (
                      <span className="h-6 w-px bg-gray-200 dark:bg-gray-600 mx-1" aria-hidden />
                    )}
                    <motion.button
                      type="button"
                      onClick={() => openStepFresh(stepIdx)}
                      animate={{ scale: isCurrent ? 1.05 : 1 }}
                      transition={{ duration: 0.15 }}
                      className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold cursor-pointer select-none transition-all duration-200 border
                        ${isCompleted && !isCurrent ? 'bg-red-600 text-white border-red-600 opacity-80' : ''}
                        ${isCurrent ? 'bg-red-600 text-white border-red-600 shadow-md' : ''}
                        ${isFuture ? 'bg-white dark:bg-dark-card text-gray-400 dark:text-gray-500 border-gray-300 dark:border-gray-600' : ''}
                        ${isSideTab && !isCurrent ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-700' : ''}
                      `}
                    >
                      <step.icon className="h-4 w-4 shrink-0" />
                      <span>{step.name}</span>
                    </motion.button>
                    {stepIdx < FLOW_STEP_COUNT - 1 && (
                      <ArrowRight
                        className={`h-4 w-4 shrink-0 ${
                          stepIdx < currentStep ? 'text-red-500' : 'text-gray-300 dark:text-gray-600'
                        }`}
                      />
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>

          {/* Desktop nav buttons */}
          <div className="hidden sm:flex justify-between items-center pb-4 border-b dark:border-gray-700 mt-4">
            <Button onClick={handlePrev} disabled={currentStep === 0} variant="secondary">
              <ArrowLeft className="h-5 w-5 mr-2" /> Previous
            </Button>
            {canGoNextInFlow && (
              <Button onClick={handleNext} disabled={nextBusy}>
                {nextBusy ? 'Saving…' : 'Next'} <ArrowRight className="h-5 w-5 ml-2" />
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="min-h-[320px] px-3 pt-4 sm:px-0 sm:pt-0">
        {!resettingStep && (
          <ActiveComponent
            key={`${steps[currentStep].id}-${freshNonce}`}
            jobId={activeJobId}
            registerOnNext={registerOnNext}
          />
        )}
      </div>

      {/* Mobile sticky Prev / Next — hidden on Inspection (has its own wizard nav) */}
      {currentStep !== 0 && !isWhatsAppStep && (
      <div
        className="sm:hidden fixed left-0 right-0 z-[60] border-t border-gray-200 dark:border-gray-700 bg-white/98 dark:bg-dark-card/98 backdrop-blur-md px-3 py-2.5 flex gap-2 pointer-events-auto"
        style={{ bottom: 'calc(3.85rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            handlePrev();
          }}
          disabled={currentStep === 0}
          className="flex-1 min-h-[48px] rounded-xl border border-gray-300 dark:border-gray-600 font-semibold text-gray-700 dark:text-gray-200 disabled:opacity-40 touch-manipulation active:scale-[0.98] flex items-center justify-center gap-1"
        >
          <ArrowLeft className="h-5 w-5" /> Prev
        </button>
        {canGoNextInFlow ? (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleNext();
            }}
            disabled={nextBusy}
            className="flex-[1.4] min-h-[48px] rounded-xl bg-brand-red text-white font-bold shadow-md touch-manipulation active:scale-[0.98] flex items-center justify-center gap-1 disabled:opacity-70"
          >
            {nextBusy ? 'Saving…' : 'Next'} <ArrowRight className="h-5 w-5" />
          </button>
        ) : (
          <div className="flex-[1.4] min-h-[48px] rounded-xl bg-green-600/90 text-white font-bold flex items-center justify-center text-sm">
            Final step
          </div>
        )}
      </div>
      )}
    </motion.div>
  );
};

export default Jobs;
