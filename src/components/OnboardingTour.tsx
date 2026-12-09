import React, { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Compass, Flame, Home, Users, X } from "lucide-react";

interface OnboardingTourProps {
  onClose: () => void;
  onStartFirstTask?: () => void;
  onInterestSelected?: (interest: string) => void;
  onNavigateToSection?: (section: string) => void;
}

const lessons = [
  { id: "welcome", eyebrow: "WELCOME TO NEXORA", title: "Your world starts here.", detail: "A living social network for people, ideas, creators and communities.", icon: Compass },
  { id: "swipe", eyebrow: "THE VIDEO FEED", title: "Swipe to keep discovering.", detail: "Move vertically to the next video. Every swipe brings a new story into view.", icon: Home },
  { id: "foryou", eyebrow: "FOR YOU", title: "A feed shaped around discovery.", detail: "For You brings together posts and videos selected for your interests and activity.", icon: Home },
  { id: "trending", eyebrow: "TRENDING", title: "Catch what people are talking about.", detail: "Open Trending to discover conversations and posts gaining momentum.", icon: Flame },
  { id: "friends", eyebrow: "FRIENDS", title: "Keep up with your people.", detail: "Switch to Friends to focus on people you follow and the community around you.", icon: Users },
  { id: "places", eyebrow: "EXPLORE NEXORA", title: "There is more beyond the feed.", detail: "Explore communities, World Pulse, live rooms and creator spaces whenever you want.", icon: Compass },
];

export default function OnboardingTour({ onClose, onStartFirstTask, onNavigateToSection }: OnboardingTourProps) {
  const [step, setStep] = useState(0);
  const lesson = lessons[step];
  const Icon = lesson.icon;
  const finish = () => onClose();

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-[#030711]/95 p-4 backdrop-blur-xl">
      <AnimatePresence mode="wait">
        <motion.section key={lesson.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.22 }} className="relative w-full max-w-md overflow-hidden rounded-[28px] border border-white/10 bg-[#080f1d] p-6 shadow-2xl sm:p-8">
          <button type="button" onClick={finish} aria-label="Skip NEXORA tutorial" className="absolute right-5 top-5 rounded-full p-2 text-zinc-500 transition hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button>
          <div className="mb-7 flex items-center justify-between pr-10">
            <div className="flex items-center gap-1.5">{lessons.map((item, index) => <span key={item.id} className={`h-1 rounded-full transition-all ${index === step ? "w-7 bg-violet-400" : index < step ? "w-4 bg-violet-400/50" : "w-4 bg-white/10"}`} />)}</div>
            <span className="text-[10px] font-semibold tabular-nums text-zinc-500">{step + 1} / {lessons.length}</span>
          </div>
          {lesson.id === "swipe" ? (
            <div className="mb-7 flex h-44 items-center justify-center gap-3 overflow-hidden rounded-2xl border border-white/10 bg-[#050a14]">
              <div className="relative h-32 w-24 overflow-hidden rounded-xl border border-violet-400/30 bg-gradient-to-br from-violet-900/70 to-slate-950"><div className="absolute inset-x-3 top-4 h-14 rounded-lg bg-white/10" /><div className="absolute bottom-3 left-3 right-3 h-2 rounded-full bg-white/20" /><motion.div animate={{ y: [0, -10, -42, -52], opacity: [1, 1, 0.4, 0] }} transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }} className="absolute inset-0 flex items-center justify-center text-2xl">▶</motion.div></div>
              <div className="flex flex-col items-center gap-2 text-violet-300"><motion.div animate={{ y: [16, -16, 16] }} transition={{ duration: 1.3, repeat: Infinity }}><ArrowRight className="h-5 w-5 rotate-[-90deg]" /></motion.div><span className="text-[10px] font-bold uppercase tracking-widest">Swipe up</span></div>
              <div className="relative h-32 w-24 overflow-hidden rounded-xl border border-white/10 bg-gradient-to-br from-slate-800 to-[#080d19]"><div className="absolute inset-x-3 top-4 h-14 rounded-lg bg-white/10" /><div className="absolute bottom-3 left-3 right-3 h-2 rounded-full bg-white/20" /></div>
            </div>
          ) : (
            <div className="mb-7 flex h-36 items-center justify-center rounded-2xl border border-white/10 bg-gradient-to-br from-[#101a30] to-[#080d19]"><div className="flex items-center gap-3 rounded-2xl border border-violet-400/20 bg-violet-500/[0.08] px-5 py-4"><Icon className="h-7 w-7 text-violet-300" /><span className="text-sm font-bold text-white">{lesson.id === "welcome" ? "NEXORA" : lesson.eyebrow}</span></div></div>
          )}
          <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-violet-300">{lesson.eyebrow}</p>
          <h2 className="mt-3 text-2xl font-black leading-tight tracking-tight text-white">{lesson.title}</h2>
          <p className="mt-3 text-sm leading-6 text-zinc-400">{lesson.detail}</p>
          {(lesson.id === "foryou" || lesson.id === "trending" || lesson.id === "friends") && <div className="mt-5 flex flex-wrap gap-2">{["For You", "Trending", "Friends"].map(label => <span key={label} className={`rounded-full border px-3 py-2 text-xs font-bold ${label.toLowerCase() === lesson.id ? "border-violet-400/40 bg-violet-500/15 text-violet-200" : "border-white/10 bg-white/[0.03] text-zinc-500"}`}>{label}</span>)}</div>}
          {lesson.id === "places" && <div className="mt-5 flex flex-wrap gap-2">{["Explore", "World Pulse", "Communities", "Live"].map((label, index) => <button key={label} type="button" onClick={() => onNavigateToSection?.(["explore", "pulse", "communities", "live"][index])} className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-zinc-300 transition hover:border-violet-400/40 hover:text-white">{label}</button>)}</div>}
          <div className="mt-8 flex items-center gap-3">
            {step > 0 && <button type="button" onClick={() => setStep(value => value - 1)} className="rounded-xl border border-white/10 px-4 py-3 text-sm font-bold text-zinc-300 transition hover:bg-white/5"><ArrowLeft className="h-4 w-4" /></button>}
            <button type="button" onClick={() => step < lessons.length - 1 ? setStep(value => value + 1) : finish()} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3.5 text-sm font-bold text-white transition hover:bg-violet-500">{step < lessons.length - 1 ? "Next" : "Start exploring"} <ArrowRight className="h-4 w-4" /></button>
          </div>
          <button type="button" onClick={finish} className="mt-3 w-full py-2 text-xs font-semibold text-zinc-500 transition hover:text-white">Skip tutorial</button>
        </motion.section>
      </AnimatePresence>
    </div>
  );
}
