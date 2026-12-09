import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ArrowRight, ArrowLeft, Smartphone, Lock, Mail, User as UserIcon, X, 
  ShieldCheck, FileText, Globe, Sparkles, Eye, EyeOff, Check, 
  Search, RefreshCw, AlertCircle, Camera, CheckCircle2, ChevronDown,
  Flame, HelpCircle
} from 'lucide-react';

import { User } from '../types';
import NexoraBranding from './NexoraBranding';
import NexoraLoader from './NexoraLoader';
import VohIcon from './VohIcon';
import { checkUsernameStatus, UsernameStatus } from '../utils/username';
import { 
  ConfirmationResult
} from 'firebase/auth';
import { AuthService } from '../services/firebase/authService';
import { normalizeE164PhoneNumber } from '../utils/phoneNumber';
import { ProfileService } from '../services/firebase/profileService';
import { EmailService } from '../services/firebase/emailService';
import { SecurityNotificationService } from '../services/firebase/securityNotificationService';
import { isPhoneAuthAvailable } from '../utils/authMethodAvailability';
import { uploadMediaFile } from '../services/firebase/storageService';
import BirthdayWheelPicker from './BirthdayWheelPicker';

const runtimeEnv = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env || {}) as Record<string, string | undefined>;
const PHONE_AUTH_ENABLED = isPhoneAuthAvailable(runtimeEnv);

interface AuthViewProps {
  onLoginSuccess: (loggedUser: User) => void;
  promptReason?: string;
  initialMode?: 'login' | 'signup';
}

const COUNTRIES = [
  { code: '+1', name: 'United States', flag: '🇺🇸' },
  { code: '+1', name: 'Canada', flag: '🇨🇦' },
  { code: '+44', name: 'United Kingdom', flag: '🇬🇧' },
  { code: '+234', name: 'Nigeria', flag: '🇳🇬' },
  { code: '+33', name: 'France', flag: '🇫🇷' },
  { code: '+49', name: 'Germany', flag: '🇩🇪' },
  { code: '+81', name: 'Japan', flag: '🇯🇵' },
  { code: '+91', name: 'India', flag: '🇮🇳' },
  { code: '+55', name: 'Brazil', flag: '🇧🇷' },
  { code: '+61', name: 'Australia', flag: '🇦🇺' },
  { code: '+27', name: 'South Africa', flag: '🇿🇦' },
  { code: '+254', name: 'Kenya', flag: '🇰🇪' },
  { code: '+233', name: 'Ghana', flag: '🇬🇭' },
  { code: '+34', name: 'Spain', flag: '🇪🇸' },
  { code: '+39', name: 'Italy', flag: '🇮🇹' },
  { code: '+52', name: 'Mexico', flag: '🇲🇽' },
  { code: '+971', name: 'UAE', flag: '🇦🇪' },
  { code: '+966', name: 'Saudi Arabia', flag: '🇸🇦' },
  { code: '+65', name: 'Singapore', flag: '🇸🇬' },
  { code: '+82', name: 'South Korea', flag: '🇰🇷' },
  { code: '+31', name: 'Netherlands', flag: '🇳🇱' }
];

const INTEREST_TOPICS = [
  { label: 'Technology & AI', icon: '⚡' },
  { label: 'Science & Physics', icon: '🌌' },
  { label: 'Art & Design', icon: '🎨' },
  { label: 'Philosophy & Mind', icon: '🧠' },
  { label: 'Music & Audio', icon: '🎵' },
  { label: 'Startups & Business', icon: '🚀' },
  { label: 'Writing & Stories', icon: '✍️' },
  { label: 'Nature & Earth', icon: '🌿' },
  { label: 'Crypto & Web3', icon: '🔐' },
];

const MAX_FAILED_ATTEMPTS = 5;

export default function AuthView({ onLoginSuccess, promptReason, initialMode }: AuthViewProps) {
  // Navigation & Auth Flow Modes
  const [authMode, setAuthMode] = useState<'login' | 'signup' | 'forgot_password'>(() => initialMode || (typeof window !== 'undefined' && (new URLSearchParams(window.location.search).has('beta') || new URLSearchParams(window.location.search).has('signup')) ? 'signup' : 'login'));
  const [betaInviteCode] = useState(() => typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('beta') || '' : '');
  
  // Method selection in signup: 'choose' | 'email' | 'phone'
  const [signupMethod, setSignupMethod] = useState<'choose' | 'email' | 'phone'>('email');

  // Login & Registration Inputs
  const [identifierInput, setIdentifierInput] = useState(''); // Email for password login; phone uses OTP flow.
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Signup fields
  const [signupName, setSignupName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupDateOfBirth, setSignupDateOfBirth] = useState('');
  const [signupPhone, setSignupPhone] = useState('');
  const [signupUsername, setSignupUsername] = useState('');
  const [signupUsernameStatus, setSignupUsernameStatus] = useState<UsernameStatus>({ status: 'empty', message: 'Choose a unique username.', suggestions: [] });
  const [emailSignupStep, setEmailSignupStep] = useState<'birthday' | 'details' | 'username'>('birthday');
  const [emailOtpPending, setEmailOtpPending] = useState(false);
  const [emailVerificationCode, setEmailVerificationCode] = useState('');
  const [pendingEmailSignupUser, setPendingEmailSignupUser] = useState<User | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  // Phone Auth states
  const [phoneNumber, setPhoneNumber] = useState('');
  const [selectedCountry, setSelectedCountry] = useState(COUNTRIES.find(country => country.code === '+234') || COUNTRIES[0]);
  const [showCountryPicker, setShowCountryPicker] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const [smsSent, setSmsSent] = useState(false);
  const [verificationCode, setVerificationCode] = useState('');
  const [otpCountdown, setOtpCountdown] = useState(0);
  const [phoneConfirmationResult, setPhoneConfirmationResult] = useState<ConfirmationResult | null>(null);

  // Forgot Password states
  const [recoveryIdentifier, setRecoveryIdentifier] = useState('');
  
  // Status & UI feedback
  const [isPending, setIsPending] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Google Account Picker Modal state
  // REMOVED: Using native Firebase picker flow
  
  // Onboarding Wizard states (after signup / new Google user)
  const [onboardingUser, setOnboardingUser] = useState<User | null>(null);
  const [onboardingStep, setOnboardingStep] = useState<1 | 2 | 3>(1); // 1: Username, 2: Photo, 3: Interests
  
  // Step 1 Username
  const [onboardingUsername, setOnboardingUsername] = useState('');
  const [usernameStatus, setUsernameStatus] = useState<UsernameStatus>({
    status: 'empty',
    message: 'Please choose a username handle.',
    suggestions: []
  });

  // Step 2 Avatar
  const [selectedAvatar, setSelectedAvatar] = useState('');
  const [selectedCover, setSelectedCover] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const coverFileInputRef = useRef<HTMLInputElement>(null);

  // Step 3 Interests
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);

  // Policy Modal
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const [policyTab, setPolicyTab] = useState<'terms' | 'privacy'>('terms');

  // Username validation effect during onboarding
  useEffect(() => {
    if (onboardingUser) {
      const res = checkUsernameStatus(onboardingUsername, onboardingUser.id);
      setUsernameStatus(res);
    }
  }, [onboardingUsername, onboardingUser]);

  // Check real username ownership while the new member edits their handle.
  useEffect(() => {
    const clean = signupUsername.trim().toLowerCase();
    const localStatus = checkUsernameStatus(clean);
    if (localStatus.status !== 'available') {
      setSignupUsernameStatus(localStatus);
      return;
    }
    let active = true;
    setSignupUsernameStatus({ status: 'empty', message: 'Checking username availability…', suggestions: [] });
    const timer = window.setTimeout(() => {
      ProfileService.checkUsernameExists(clean).then(taken => {
        if (!active) return;
        setSignupUsernameStatus(taken
          ? { status: 'taken', message: 'This username is already in use. Choose another.', suggestions: [] }
          : { status: 'available', message: 'Username available ✓', suggestions: [] });
      }).catch(() => {
        if (active) setSignupUsernameStatus({ status: 'empty', message: 'Could not check availability. Try again.', suggestions: [] });
      });
    }, 300);
    return () => { active = false; window.clearTimeout(timer); };
  }, [signupUsername]);

  // OTP Timer countdown
  useEffect(() => {
    if (otpCountdown > 0) {
      const timer = setTimeout(() => setOtpCountdown(prev => prev - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [otpCountdown]);

  // Clear messages on mode switch
  const switchAuthMode = (mode: 'login' | 'signup' | 'forgot_password') => {
    setAuthMode(mode);
    setSignupMethod(mode === 'signup' ? 'email' : 'choose');
    if (mode === 'signup') setEmailSignupStep('birthday');
    setErrorMsg('');
    setSuccessMsg('');
    setIsPending(false);
    setSmsSent(false);
    setVerificationCode('');
  };

  // Beta invitations are claimed only after the visitor completes a real sign-in.
  const applyBetaInvite = async () => {
    if (!betaInviteCode) return;
    try {
      await AuthService.claimBetaInvite(betaInviteCode);
      const params = new URLSearchParams(window.location.search);
      params.delete('beta');
      const query = params.toString();
      window.history.replaceState({}, '', window.location.pathname + (query ? `?${query}` : '') + window.location.hash);
      setSuccessMsg('Your NEXORA Founding Beta invitation is active.');
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Your account is ready, but the beta invitation could not be applied.');
    }
  };

  // Google Sign In Handler
  const handleGoogleSignInClick = async () => {
    setErrorMsg('');
    setIsPending(true);
    setStatusMessage('Opening Google Account Picker...');

    try {
      const { user, isNewUser } = await AuthService.signInWithGoogle();
      await applyBetaInvite();
      setIsPending(false);
      if (isNewUser) {
        setOnboardingUser(user);
        setOnboardingUsername(user.username);
        setOnboardingStep(1);
      } else {
        onLoginSuccess(user);
      }
    } catch (error: any) {
      setIsPending(false);
      if (error.code === 'auth/cancelled-popup-request' || error.code === 'auth/popup-closed-by-user') {
        setErrorMsg('Sign-in cancelled.');
      } else {
        setErrorMsg(AuthService.mapFirebaseError(error));
      }
    }
  };

  // Handle Unified Intelligent Login
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!identifierInput.trim()) {
      setErrorMsg('Please enter your email address. Phone sign-in uses a verification code.');
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(identifierInput.trim())) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    if (!passwordInput) {
      setErrorMsg('Please enter your password.');
      return;
    }

    const query = identifierInput.trim().toLowerCase();

    // Rate Limiting Check
    const rateLimit = AuthService.getRateLimitStatus(query);
    if (rateLimit.isLocked) {
      setErrorMsg(`🔒 Sign-in is temporarily paused on this device after several failed attempts. Please retry in ${rateLimit.remainingSeconds} seconds.`);
      return;
    }

    setIsPending(true);
    setStatusMessage('Checking your sign-in details…');

    try {
      const { firebaseUser, user } = await AuthService.loginWithEmail(query, passwordInput, rememberMe);
      AuthService.clearFailedAttempts(query);
      if (rememberMe) {
        localStorage.setItem('nexora_remembered_identifier', query);
      } else {
        localStorage.removeItem('nexora_remembered_identifier');
      }
      if (firebaseUser.email && !firebaseUser.emailVerified) {
        // Existing unverified email accounts are guided into the same code flow.
        setPendingEmailSignupUser(user);
        setSignupEmail(firebaseUser.email);
        setSignupMethod('email');
        setEmailOtpPending(true);
        setAuthMode('signup');
        setOtpCountdown(60);
        try {
          await AuthService.sendEmailVerificationCode();
          setSuccessMsg(`Verify your email with the 6-digit code sent to ${firebaseUser.email}.`);
        } catch (verificationError) {
          setErrorMsg(verificationError instanceof Error ? verificationError.message : 'NEXORA could not send your verification code.');
        }
        setIsPending(false);
        return;
      }
      await applyBetaInvite();
      setIsPending(false);
      onLoginSuccess(user);
    } catch (error: any) {
      setIsPending(false);
      const lock = AuthService.getRateLimitStatus(query);
      if (lock.isLocked) {
        setErrorMsg('This device has temporarily paused sign-in. Please wait five minutes before trying again.');
      } else if (error?.code === 'auth/invalid-credential' || error?.code === 'auth/user-not-found' || error?.code === 'auth/wrong-password') {
        setErrorMsg(`The email or password you entered is incorrect. (${MAX_FAILED_ATTEMPTS - lock.attemptsCount} attempts remaining)`);
      } else {
        setErrorMsg(AuthService.mapFirebaseError(error));
      }
    }
  };

  // Handle Phone OTP Request (Production Firebase SMS Auth)
  const handlePhoneOtpRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!PHONE_AUTH_ENABLED) {
      setErrorMsg('Phone verification is not available yet. Please use email and password or Google.');
      return;
    }
    setErrorMsg('');
    setSuccessMsg('');

    const fullPhone = normalizeE164PhoneNumber(phoneNumber, selectedCountry.code);
    if (!fullPhone) {
      setErrorMsg('Please enter a valid phone number. You can include your country code or use the selected country.');
      return;
    }

    setIsPending(true);
    setStatusMessage(`Sending SMS verification code to ${fullPhone}...`);

    try {
      // Initialize Firebase RecaptchaVerifier
      const verifier = AuthService.initRecaptchaVerifier('recaptcha-container');
      const confirmationResult = await AuthService.sendPhoneSMS(fullPhone, verifier);
      
      setPhoneConfirmationResult(confirmationResult);
      setIsPending(false);
      setSmsSent(true);
      setOtpCountdown(60);
      setVerificationCode(''); // Never auto-fill or display OTP code
      setSuccessMsg('SMS verification code sent to your phone.');
    } catch (err: any) {
      setIsPending(false);
      
      if (err.code === 'auth/invalid-phone-number') {
        setErrorMsg('Invalid phone number format. Please check the digits and try again.');
      } else if (err.code === 'auth/captcha-check-failed' || err.code === 'auth/invalid-app-credential') {
        setErrorMsg('Phone verification reCAPTCHA check failed. Please refresh and try again.');
      } else if (err.code === 'auth/too-many-requests') {
        setErrorMsg('Too many SMS requests sent to this number. Please wait before trying again.');
      } else {
        setErrorMsg(AuthService.mapFirebaseError(err));
      }
    }
  };

  // Handle Phone OTP Verify (Production Firebase SMS Verification)
  const handlePhoneOtpVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!PHONE_AUTH_ENABLED) {
      setErrorMsg('Phone verification is not available yet. Please use email sign-in.');
      return;
    }
    setErrorMsg('');

    const cleanCode = verificationCode.trim();
    if (cleanCode.length !== 6) {
      setErrorMsg('Please enter the complete 6-digit verification code sent to your SMS inbox.');
      return;
    }

    setIsPending(true);
    setStatusMessage('Verifying security code...');

    try {
      if (phoneConfirmationResult) {
        // Verify code with real Firebase Auth ConfirmationResult
        const { user: nexoraUser, isNewUser } = await AuthService.confirmPhoneOTP(phoneConfirmationResult, cleanCode);
        await applyBetaInvite();
        setIsPending(false);
        if (isNewUser) {
          setOnboardingUser(nexoraUser);
          setOnboardingUsername(nexoraUser.username);
          setOnboardingStep(1);
        } else {
          onLoginSuccess(nexoraUser);
        }

      } else {
        throw new Error('Your code has expired. Please request a new one.');
      }
    } catch (err: any) {
      setIsPending(false);
      if (err.code === 'auth/invalid-verification-code') {
        setErrorMsg('Invalid verification code. Please check the SMS message and enter the correct 6-digit code.');
      } else if (err.code === 'auth/code-expired') {
        setErrorMsg('Verification code has expired. Please tap "Resend SMS Code" to receive a new code.');
      } else {
        setErrorMsg(AuthService.mapFirebaseError(err));
      }
    }
  };

  // Validate the account details, then let the member claim a username before Firebase account creation.
  const handleEmailSignupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!signupDateOfBirth) {
      setErrorMsg('Please add your birthday before continuing.');
      setEmailSignupStep('birthday');
      return;
    }
    const birthDate = new Date(signupDateOfBirth + 'T00:00:00.000Z');
    const ageCutoff = new Date();
    ageCutoff.setUTCFullYear(ageCutoff.getUTCFullYear() - 13);
    if (!Number.isFinite(birthDate.getTime()) || birthDate > ageCutoff) {
      setErrorMsg('You must be at least 13 years old to create a NEXORA account.');
      setEmailSignupStep('birthday');
      return;
    }
    if (!signupName.trim()) { setErrorMsg('Please enter your display name.'); return; }
    if (!/^\\S+@\\S+\\.\\S+$/.test(signupEmail.trim())) { setErrorMsg('Please enter a valid email address.'); return; }
    if (signupPassword.length < 8) { setErrorMsg('Password must be at least 8 characters long.'); return; }
    if (!acceptedTerms) { setErrorMsg('Please accept Nexora Terms of Service and Privacy Policy.'); return; }
    const suggested = signupEmail.trim().toLowerCase().split('@')[0].replace(/[^a-z0-9_]/g, '').slice(0, 20);
    setSignupUsername(suggested);
    setSignupUsernameStatus(checkUsernameStatus(suggested));
    setEmailSignupStep('username');
  };

  const handleEmailRegistrationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const cleanUsername = signupUsername.trim().toLowerCase();
    const localStatus = checkUsernameStatus(cleanUsername);
    if (localStatus.status !== 'available') { setSignupUsernameStatus(localStatus); setErrorMsg(localStatus.message); return; }
    setIsPending(true);
    setStatusMessage('Checking username and creating your NEXORA account…');
    const cleanEmail = signupEmail.toLowerCase().trim();
    try {
      if (await ProfileService.checkUsernameExists(cleanUsername)) {
        setSignupUsernameStatus({ status: 'taken', message: 'This username is already in use. Choose another.', suggestions: [] });
        setErrorMsg('That username is already in use. Please choose another.');
        setIsPending(false);
        return;
      }
      const res = await AuthService.registerUserWithEmail(
        cleanEmail,
        signupPassword,
        signupName.trim(),
        cleanUsername,
        { dateOfBirth: signupDateOfBirth, phone: signupPhone.trim() || undefined }
      );
      setPendingEmailSignupUser(res.user);
      setEmailOtpPending(true);
      setOtpCountdown(60);
      await AuthService.sendEmailVerificationCode();
      setSuccessMsg(`We sent a 6-digit code to ${cleanEmail}. It expires in 10 minutes.`);
      setIsPending(false);
    } catch (firebaseErr: any) {
      setIsPending(false);
      setErrorMsg(firebaseErr instanceof Error ? firebaseErr.message : AuthService.mapFirebaseError(firebaseErr));
    }
  };

  const handleEmailOtpVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!/^\d{6}$/.test(emailVerificationCode.trim())) {
      setErrorMsg('Enter the complete 6-digit code sent to your email.');
      return;
    }
    if (!pendingEmailSignupUser) {
      setErrorMsg('Your signup session could not be restored. Sign in and request a new verification code.');
      return;
    }
    setIsPending(true);
    setStatusMessage('Verifying your email address…');
    try {
      await AuthService.verifyEmailVerificationCode(emailVerificationCode.trim());
      await applyBetaInvite();
      setEmailOtpPending(false);
      setEmailVerificationCode('');
      const verifiedUser = { ...pendingEmailSignupUser, isVerified: true };
      setPendingEmailSignupUser(null);
      setIsPending(false);
      setSuccessMsg('');
      localStorage.setItem('nexora_just_signed_up', 'true');
      onLoginSuccess(verifiedUser);
    } catch (error) {
      setIsPending(false);
      setErrorMsg(error instanceof Error ? error.message : 'NEXORA could not verify that code. Please try again.');
    }
  };

  const handleEmailOtpResend = async () => {
    setErrorMsg('');
    setIsPending(true);
    try {
      setOtpCountdown(60);
      await AuthService.sendEmailVerificationCode();
      setSuccessMsg('A new verification code has been sent to your email.');
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'NEXORA could not resend your code.');
    } finally {
      setIsPending(false);
    }
  };

  // Password strength meter calculation
  const getPasswordStrength = (pwd: string) => {
    if (!pwd) return { label: '', color: '', percent: 0 };
    let score = 0;
    if (pwd.length >= 8) score++;
    if (/[A-Z]/.test(pwd)) score++;
    if (/[0-9]/.test(pwd)) score++;
    if (/[^A-Za-z0-9]/.test(pwd)) score++;

    if (score <= 1) return { label: 'Weak', color: 'bg-rose-500', percent: 25 };
    if (score === 2) return { label: 'Fair', color: 'bg-amber-500', percent: 50 };
    if (score === 3) return { label: 'Good', color: 'bg-blue-500', percent: 75 };
    return { label: 'Strong', color: 'bg-emerald-500', percent: 100 };
  };

  // Forgot Password Submit Handler (Firebase Password Reset Email)
  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!recoveryIdentifier.trim()) {
      setErrorMsg('Please enter your account email address.');
      return;
    }

    setIsPending(true);
    setStatusMessage('If an account exists, Firebase will send reset instructions.');

    const targetEmail = recoveryIdentifier.trim().toLowerCase();

    try {
      await AuthService.sendPasswordReset(targetEmail);
      setIsPending(false);
      setSuccessMsg('If an account exists for that email, password reset instructions will be sent. Check your inbox and spam folder.');
      setTimeout(() => {
        switchAuthMode('login');
        setIdentifierInput(targetEmail);
      }, 2500);
    } catch (err: any) {
      setIsPending(false);
      setErrorMsg(AuthService.mapFirebaseError(err));
    }
  };

  // Onboarding Step 1: Save Username
  const handleSaveUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onboardingUser) return;

    if (usernameStatus.status !== 'available') {
      setErrorMsg(usernameStatus.message);
      return;
    }

    setIsPending(true);
    setErrorMsg('');
    try {
      const reservedUsername = await ProfileService.reserveUsername(onboardingUser.id, onboardingUsername);
      const updatedUser: User = {
        ...onboardingUser,
        username: reservedUsername
      };
      setOnboardingUser(updatedUser);
      setOnboardingStep(2);
    } catch (error: any) {
      setErrorMsg(error?.message || 'That username is no longer available. Please choose another handle.');
    } finally {
      setIsPending(false);
    }
  };

  const readOnboardingImage = (file: File, onReady: (dataUrl: string) => void) => {
    if (!file.type.startsWith('image/') || file.size <= 0 || file.size > 12 * 1024 * 1024) {
      setErrorMsg('Choose an image smaller than 12 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = event => {
      if (typeof event.target?.result === 'string') onReady(event.target.result);
    };
    reader.onerror = () => setErrorMsg('NEXORA could not read that image. Please try another photo.');
    reader.readAsDataURL(file);
  };

  const handleCustomAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) readOnboardingImage(file, setSelectedAvatar);
  };

  const handleCustomCoverUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) readOnboardingImage(file, setSelectedCover);
  };

  const handleSaveAvatar = () => {
    if (!onboardingUser) return;
    const updatedUser: User = {
      ...onboardingUser,
      avatar: selectedAvatar
    };
    setOnboardingUser(updatedUser);
    setOnboardingStep(3);
  };

  // Onboarding Step 3: Interests Selection Finish
  const toggleInterest = (topicLabel: string) => {
    setSelectedInterests(prev => 
      prev.includes(topicLabel) ? prev.filter(t => t !== topicLabel) : [...prev, topicLabel]
    );
  };

  const handleCompleteOnboarding = async (interests = selectedInterests) => {
    if (!onboardingUser) return;

    const interestDNAObj = interests.reduce((acc, topic) => {
      acc[topic.toLowerCase()] = 99;
      return acc;
    }, {} as Record<string, number>);

    const finalUser: User = {
      ...onboardingUser,
      interestDNA: interestDNAObj
    };

    let persistedAvatar = finalUser.avatar;
    let persistedCover = selectedCover || finalUser.coverImage || '';
    setIsPending(true);
    setErrorMsg('');
    try {
      if (persistedAvatar.startsWith('data:image/')) {
        const avatarBlob = await fetch(persistedAvatar).then(response => {
          if (!response.ok) throw new Error('NEXORA could not prepare your profile photo.');
          return response.blob();
        });
        const uploadedAvatar = await uploadMediaFile({
          file: avatarBlob,
          userId: finalUser.id,
          fileName: 'profile-avatar-onboarding',
        });
        persistedAvatar = uploadedAvatar.downloadUrl;
      }
      if (persistedCover.startsWith('data:image/')) {
        const coverBlob = await fetch(persistedCover).then(response => {
          if (!response.ok) throw new Error('NEXORA could not prepare your cover photo.');
          return response.blob();
        });
        const uploadedCover = await uploadMediaFile({
          file: coverBlob,
          userId: finalUser.id,
          fileName: 'profile-cover-onboarding',
          metadata: { purpose: 'profile-cover' },
        });
        persistedCover = uploadedCover.downloadUrl;
      }
      await AuthService.updateUserProfile(finalUser.id, {
        username: finalUser.username,
        avatar: persistedAvatar,
        coverImage: persistedCover,
        interestDNA: finalUser.interestDNA
      });
    } catch (e: any) {
      setErrorMsg(e?.message || 'Your account was created, but profile setup could not be completed. Please retry.');
      setIsPending(false);
      return;
    }

    localStorage.setItem('nexora_just_signed_up', 'true');

    // Launch into home feed!
    setIsPending(false);
    onLoginSuccess({ ...finalUser, avatar: persistedAvatar, coverImage: persistedCover });
  };

  // Render Onboarding Screen if new user onboarding is active
  if (onboardingUser) {
    return (
      <div className="min-h-screen bg-[#04020a] text-white flex flex-col justify-center items-center p-4 sm:p-8 relative overflow-hidden font-sans">
        {/* Background ambient lighting */}
        <div className="absolute top-[-15%] left-[20%] w-[500px] h-[500px] bg-violet-600/10 rounded-full blur-[140px] pointer-events-none" />
        <div className="absolute bottom-[-15%] right-[20%] w-[500px] h-[500px] bg-fuchsia-600/10 rounded-full blur-[140px] pointer-events-none" />

        <div className="w-full max-w-lg z-10">
          <div className="flex flex-col items-center mb-6 text-center">
            <NexoraBranding size="lg" showSubtitle={false} className="mb-3" />
            <div className="flex items-center gap-1.5 bg-violet-950/60 border border-white/10 px-3 py-1 rounded-full">
              <span className="text-[10px] font-mono uppercase tracking-widest text-violet-300 font-bold">
                Account Setup • Step {onboardingStep} of 3
              </span>
            </div>
          </div>

          <motion.div 
            key={`onboarding-step-${onboardingStep}`}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="bg-[#0a0718]/80 border border-white/10 backdrop-blur-2xl rounded-3xl p-6 sm:p-8 shadow-[0_20px_50px_rgba(0,0,0,0.8)]"
          >
            {/* Step 1: Choose Username */}
            {onboardingStep === 1 && (
              <form onSubmit={handleSaveUsername} className="space-y-6">
                <div>
                  <h2 className="text-xl font-extrabold text-white tracking-tight">Choose Your Username</h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    Your unique handle on Nexora. You can change this anytime.
                  </p>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-zinc-300 block">Username Handle</label>
                  <div className="relative flex items-center">
                    <span className="absolute left-4 text-violet-400 font-bold text-sm">@</span>
                    <input 
                      type="text"
                      value={onboardingUsername}
                      onChange={(e) => setOnboardingUsername(e.target.value.toLowerCase().trim())}
                      placeholder="username"
                      maxLength={20}
                      className="w-full pl-9 pr-10 py-3.5 bg-black/40 border border-white/10 rounded-2xl text-sm font-bold text-white placeholder-zinc-600 focus:outline-none focus:border-violet-500 transition-all"
                    />
                    {usernameStatus.status === 'available' && (
                      <CheckCircle2 className="w-5 h-5 text-emerald-400 absolute right-3.5" />
                    )}
                  </div>

                  {/* Status Indicator */}
                  {onboardingUsername && (
                    <div className="flex items-center gap-2 mt-2 text-xs font-semibold">
                      {usernameStatus.status === 'available' && (
                        <span className="text-emerald-400 flex items-center gap-1 bg-emerald-950/40 border border-emerald-500/20 px-2.5 py-1 rounded-lg">
                          ✓ Available
                        </span>
                      )}
                      {usernameStatus.status === 'taken' && (
                        <span className="text-rose-400 bg-rose-950/40 border border-rose-500/20 px-2.5 py-1 rounded-lg">
                          Already taken
                        </span>
                      )}
                      {usernameStatus.status === 'too_short' && (
                        <span className="text-amber-400 bg-amber-950/40 border border-amber-500/20 px-2.5 py-1 rounded-lg">
                          Username too short
                        </span>
                      )}
                      {usernameStatus.status === 'too_long' && (
                        <span className="text-amber-400 bg-amber-950/40 border border-amber-500/20 px-2.5 py-1 rounded-lg">
                          Username too long
                        </span>
                      )}
                      {usernameStatus.status === 'invalid_chars' && (
                        <span className="text-rose-400 bg-rose-950/40 border border-rose-500/20 px-2.5 py-1 rounded-lg">
                          {usernameStatus.message}
                        </span>
                      )}
                      {usernameStatus.status === 'reserved' && (
                        <span className="text-rose-400 bg-rose-950/40 border border-rose-500/20 px-2.5 py-1 rounded-lg">
                          Reserved handle
                        </span>
                      )}
                    </div>
                  )}

                  {/* Suggestions list */}
                  {usernameStatus.suggestions.length > 0 && (
                    <div className="mt-3 p-3 bg-violet-950/30 border border-white/10 rounded-2xl">
                      <span className="text-[10px] font-mono text-violet-300 uppercase font-bold block mb-2">
                        Suggested Handles:
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {usernameStatus.suggestions.map((sug) => (
                          <button
                            key={sug}
                            type="button"
                            onClick={() => setOnboardingUsername(sug)}
                            className="px-3 py-1 bg-violet-600/20 hover:bg-violet-600/40 border border-white/10 text-violet-200 text-xs font-mono font-bold rounded-xl transition-all cursor-pointer"
                          >
                            @{sug}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={usernameStatus.status !== 'available' || isPending}
                  className="w-full py-3.5 bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 disabled:opacity-40 text-white font-bold rounded-2xl text-sm transition-all shadow-[0_4px_20px_rgba(139,92,246,0.3)] flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>{isPending ? 'Checking handle…' : 'Continue'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            )}

            {/* Step 2: Profile Photo (Optional) */}
            {onboardingStep === 2 && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-xl font-extrabold text-white tracking-tight">Add Profile Photo</h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    Add your own photo, or continue with the neutral NEXORA placeholder.
                  </p>
                </div>

                {/* Optional cover photo */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-zinc-200">Cover photo</p>
                      <p className="text-[10px] text-zinc-500">Optional. You can add or change it later.</p>
                    </div>
                    <button type="button" onClick={() => coverFileInputRef.current?.click()} className="shrink-0 rounded-xl border border-violet-400/25 bg-violet-500/10 px-3 py-2 text-[10px] font-bold text-violet-200 hover:bg-violet-500/20">
                      {selectedCover ? 'Change cover' : 'Add cover'}
                    </button>
                  </div>
                  <div className="h-24 w-full overflow-hidden rounded-xl border border-white/10 bg-gradient-to-r from-[#21134b] to-[#090714]">
                    {selectedCover ? <img src={selectedCover} alt="Cover photo preview" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-[10px] text-zinc-500">NEXORA cover preview</div>}
                  </div>
                  <input ref={coverFileInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={handleCustomCoverUpload} className="hidden" />
                </div>

                {/* Avatar Preview */}
                <div className="flex flex-col items-center gap-3">
                  <div className="relative group">
                    {selectedAvatar ? (
                      <img
                        src={selectedAvatar}
                        alt="Avatar preview"
                        className="w-24 h-24 rounded-full object-cover border-2 border-violet-500 shadow-[0_0_25px_rgba(139,92,246,0.4)]"
                      />
                    ) : (
                      <div
                        aria-label="Neutral NEXORA avatar placeholder"
                        className="w-24 h-24 rounded-full border-2 border-violet-500/60 bg-gradient-to-br from-[#21134b] to-[#090714] flex items-center justify-center shadow-[0_0_25px_rgba(139,92,246,0.25)]"
                      >
                        <span className="text-3xl font-black text-violet-200">{(onboardingUser?.name || 'N').trim().charAt(0).toUpperCase()}</span>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="absolute bottom-0 right-0 p-2 bg-violet-600 hover:bg-violet-500 text-white rounded-full border-2 border-[#0a0718] shadow-md transition-all cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                    <input 
                      ref={fileInputRef}
                      type="file" 
                      accept="image/*"
                      onChange={handleCustomAvatarUpload}
                      className="hidden"
                    />
                  </div>
                  <span className="text-xs text-zinc-400 font-mono">@{onboardingUser.username}</span>
                </div>

                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setOnboardingStep(3)}
                    className="flex-1 py-3.5 bg-white/5 hover:bg-white/10 text-zinc-300 font-bold rounded-2xl text-xs uppercase tracking-wider transition-all cursor-pointer"
                  >
                    Skip for now
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveAvatar}
                    className="flex-1 py-3.5 bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white font-bold rounded-2xl text-xs uppercase tracking-wider transition-all shadow-[0_4px_20px_rgba(139,92,246,0.3)] cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}

            {/* Step 3: Select Interests */}
            {onboardingStep === 3 && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-xl font-extrabold text-white tracking-tight">
                    What would you like to discover on Nexora?
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    Select a few topics to shape your first experience, or skip and choose them later.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[300px] overflow-y-auto pr-1 scrollbar-thin scrollbar-thumb-violet-600/30">
                  {INTEREST_TOPICS.map((topic) => {
                    const isSelected = selectedInterests.includes(topic.label);
                    return (
                      <button
                        key={topic.label}
                        type="button"
                        onClick={() => toggleInterest(topic.label)}
                        className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center justify-between ${
                          isSelected 
                            ? 'bg-violet-600/30 border-violet-500 text-white shadow-[0_0_15px_rgba(139,92,246,0.25)]' 
                            : 'bg-black/30 border-white/5 text-zinc-400 hover:text-white hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-base">{topic.icon}</span>
                          <span className="text-xs font-bold leading-tight">{topic.label}</span>
                        </div>
                        {isSelected && <Check className="w-3.5 h-3.5 text-violet-400 shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => { void handleCompleteOnboarding(); }}
                    disabled={isPending}
                    className="min-h-12 w-full py-3 bg-gradient-to-r from-violet-600 via-fuchsia-600 to-violet-600 hover:opacity-90 disabled:opacity-60 text-white font-black rounded-2xl text-sm uppercase tracking-wider transition-all shadow-[0_4px_25px_rgba(139,92,246,0.4)] flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <VohIcon size={18} animated />
                    <span>{isPending ? 'Saving your profile…' : 'Enter Home Feed'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { void handleCompleteOnboarding([]); }}
                    disabled={isPending}
                    className="min-h-11 w-full rounded-xl border border-white/10 text-xs font-semibold text-zinc-300 hover:bg-white/5 disabled:opacity-60"
                  >Skip for now
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      </div>
    );
  }

  // Primary Login / Signup / Password Recovery Screen
  return (
    <div id="auth-main-viewport" className="min-h-screen bg-[#04020a] text-white flex flex-col justify-between p-4 sm:p-8 relative overflow-hidden font-sans">
      {/* Background Glows */}
      <div className="absolute top-[-10%] right-[-10%] w-[600px] h-[600px] bg-violet-600/10 rounded-full blur-[150px] pointer-events-none" />
      <div className="absolute bottom-[-10%] left-[-10%] w-[600px] h-[600px] bg-fuchsia-600/10 rounded-full blur-[150px] pointer-events-none" />
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#110a29_1px,transparent_1px),linear-gradient(to_bottom,#110a29_1px,transparent_1px)] bg-[size:40px_40px] opacity-20 pointer-events-none" />

      {/* Header */}
      <div className="max-w-md w-full mx-auto flex items-center justify-between z-10 py-2">
        <NexoraBranding size="md" showSubtitle={false} />
        <button
          onClick={() => setShowPolicyModal(true)}
          className="text-xs text-zinc-400 hover:text-white flex items-center gap-1 font-medium transition-colors cursor-pointer"
        >
          <HelpCircle className="w-3.5 h-3.5" />
          <span>Terms & Privacy</span>
        </button>
      </div>

      {/* Main Form Container */}
      <div className="max-w-md w-full mx-auto z-10 my-auto py-6">
        <motion.div
          key={authMode}
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -15 }}
          className="bg-[#0a0718]/80 border border-white/10 backdrop-blur-2xl rounded-3xl p-6 sm:p-8 shadow-[0_20px_50px_rgba(0,0,0,0.8)]"
        >
          {/* Error & Success Messages */}
          {errorMsg && (
            <div className="mb-5 p-3.5 bg-rose-950/60 border border-rose-500/30 rounded-2xl flex items-center gap-2.5 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="mb-5 p-3.5 bg-emerald-950/60 border border-emerald-500/30 rounded-2xl flex items-center gap-2.5 text-xs text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Pending Overlay */}
          {isPending && (
            <div className="mb-5 p-4 bg-violet-950/60 border border-white/10 rounded-2xl flex items-center gap-3 text-xs text-violet-200">
              <RefreshCw className="w-4 h-4 text-violet-400 animate-spin shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          {/* ---------------- LOGIN MODE ---------------- */}
          {authMode === 'login' && (
            <form onSubmit={handleLoginSubmit} className="space-y-5">
              <div>
                <h1 className="text-2xl font-black text-white tracking-tight">Welcome back</h1>
                <p className="text-xs text-zinc-400 mt-1">
                  Log in to your Nexora account to continue
                </p>
              </div>

              {/* Email/password login; phone OTP is a separate authentication flow. */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label htmlFor="login-email" className="text-xs font-bold text-zinc-300">Email address</label>
                  <span className="text-[10px] font-mono text-zinc-400 uppercase font-bold flex items-center gap-1"><Mail className="w-3 h-3" />Email + password</span>
                </div>
                <div className="relative flex items-center">
                  <input
                    id="login-email"
                    type="email"
                    value={identifierInput}
                    onChange={(e) => setIdentifierInput(e.target.value)}
                    placeholder="name@example.com"
                    required
                    autoComplete="email"
                    className="w-full px-4 py-3.5 bg-black/40 border border-white/10 rounded-2xl text-sm font-medium text-white placeholder-zinc-600 focus:outline-none focus:border-violet-500 transition-all"
                  />
                  <div className="absolute right-3.5 text-zinc-500">
                    <Mail className="w-4 h-4 text-[var(--nx-muted)]" aria-hidden="true" />
                  </div>
                </div>
                {PHONE_AUTH_ENABLED ? <p className="text-[11px] text-[var(--nx-muted)]">Phone sign-in uses the separate verification-code option.</p> : <p className="text-[11px] text-[var(--nx-muted)]">Phone verification is not available yet. Use email to sign in.</p>}
              </div>

              {/* Password Input */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-bold text-zinc-300">Password</label>
                  <button
                    type="button"
                    onClick={() => switchAuthMode('forgot_password')}
                    className="text-xs text-violet-400 hover:text-violet-300 font-semibold transition-colors cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative flex items-center">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Enter password"
                    required
                    className="w-full pl-4 pr-11 py-3.5 bg-black/40 border border-white/10 rounded-2xl text-sm font-medium text-white placeholder-zinc-600 focus:outline-none focus:border-violet-500 transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Remember Me */}
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="remember-me"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded border-white/20 bg-black/40 text-violet-600 focus:ring-violet-500 cursor-pointer"
                />
                <label htmlFor="remember-me" className="text-xs text-zinc-300 cursor-pointer select-none">
                  Remember this device
                </label>
              </div>

              {/* Login Submit */}
              <button
                type="submit"
                disabled={isPending}
                className="w-full py-3.5 bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white font-bold rounded-2xl text-sm transition-all shadow-[0_4px_20px_rgba(139,92,246,0.3)] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <span>Log In</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {/* Divider */}
              <div className="relative my-6 text-center">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-white/10" />
                </div>
                <span className="relative bg-[#0a0718] px-3 text-[11px] font-mono uppercase text-zinc-500 tracking-wider">
                  or continue with
                </span>
              </div>

              {/* Alternative Auth Methods */}
              <div className="grid grid-cols-2 gap-3">
                {/* Official Google Button */}
                <button
                  type="button"
                  onClick={handleGoogleSignInClick}
                  disabled={isPending}
                  aria-label="Continue with Google"
                  aria-busy={isPending}
                  className="py-3 px-4 bg-white/5 hover:bg-white/10 border border-white/10 rounded-2xl text-xs font-bold text-white flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                  <span>Google</span>
                </button>

                {PHONE_AUTH_ENABLED && (
                  <button
                    type="button"
                    onClick={() => {
                      switchAuthMode('signup');
                      setSignupMethod('phone');
                    }}
                    className="py-3 px-4 bg-white/5 hover:bg-white/10 border border-white/10 rounded-2xl text-xs font-bold text-white flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <Smartphone className="w-4 h-4 text-violet-400 shrink-0" />
                    <span>Phone</span>
                  </button>
                )}
              </div>{/* Bottom Switch to Signup */}
              <div className="pt-2 text-center text-xs text-zinc-400">
                Don't have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchAuthMode('signup')}
                  className="text-violet-400 font-bold hover:underline transition-all cursor-pointer"
                >
                  Sign up
                </button>
              </div>
            </form>
          )}

          {/* ---------------- SIGNUP MODE ---------------- */}
          {authMode === 'signup' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-black text-white tracking-tight">Create an Account</h1>
                <p className="text-xs text-zinc-400 mt-1">
                  Join Nexora to connect, create, and discover
                </p>
              </div>

              {/* Method Chooser */}
              {signupMethod === 'choose' && (
                <div className="space-y-3 pt-2">
                  {betaInviteCode && (
                    <div className="rounded-2xl border border-violet-400/30 bg-violet-500/10 p-4 space-y-2">
                      <div className="text-sm font-black text-white">You’re invited to NEXORA Founding Beta</div>
                      <p className="text-xs leading-relaxed text-violet-100/80">Complete sign-up with email, Google or a verified phone number. Your founding invitation will be applied after authentication. Opening this link will not create an account by itself.</p>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleGoogleSignInClick}
                    disabled={isPending}
                    aria-label="Continue with Google"
                    aria-busy={isPending}
                    className="w-full py-3.5 px-4 bg-white/5 hover:bg-white/10 border border-white/10 rounded-2xl text-xs font-bold text-white flex items-center justify-center gap-3 transition-all cursor-pointer"
                  >
                    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
                      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                    </svg>
                    <span>Continue with Google</span>
                  </button>

                  {PHONE_AUTH_ENABLED && (
                    <button
                      type="button"
                      onClick={() => setSignupMethod('phone')}
                      className="w-full py-3.5 px-4 bg-white/5 hover:bg-white/10 border border-white/10 rounded-2xl text-xs font-bold text-white flex items-center justify-center gap-3 transition-all cursor-pointer"
                    >
                      <Smartphone className="w-5 h-5 text-violet-400 shrink-0" />
                      <span>Continue with Phone</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setSignupMethod('email')}
                    className="w-full py-3.5 px-4 bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white font-bold rounded-2xl text-xs flex items-center justify-center gap-3 transition-all shadow-[0_4px_20px_rgba(139,92,246,0.3)] cursor-pointer"
                  >
                    <Mail className="w-5 h-5 shrink-0" />
                    <span>Continue with Email</span>
                  </button>

                  <div className="pt-4 text-center text-xs text-zinc-400">
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchAuthMode('login')}
                      className="text-violet-400 font-bold hover:underline cursor-pointer"
                    >
                      Log in
                    </button>
                  </div>
                </div>
              )}

              {/* Birthday is collected before account credentials. */}
              {signupMethod === 'email' && !emailOtpPending && emailSignupStep === 'birthday' && (
                <div className="space-y-5">
                  <div>
                    <h2 className="text-xl font-black text-white">When's your birthday?</h2>
                    <p className="mt-1 text-xs leading-5 text-zinc-400">Your birthday stays private and is never shown on your public profile.</p>
                  </div>
                  <BirthdayWheelPicker value={signupDateOfBirth} onChange={setSignupDateOfBirth} />
                  <button type="button" disabled={!signupDateOfBirth} onClick={() => { setErrorMsg(''); setEmailSignupStep('details'); }} className="w-full rounded-2xl bg-violet-600 py-3.5 text-sm font-bold text-white disabled:opacity-40">Continue <ArrowRight className="ml-2 inline h-4 w-4" /></button>
                </div>
              )}

              {signupMethod === 'email' && !emailOtpPending && emailSignupStep === 'username' && (
                <form onSubmit={handleEmailRegistrationSubmit} className="space-y-5">
                  <div>
                    <h2 className="text-xl font-black text-white">Choose your username</h2>
                    <p className="mt-1 text-xs leading-5 text-zinc-400">Your unique NEXORA handle. Usernames can only belong to one account.</p>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-zinc-300">Username</label>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-sm font-bold text-violet-300">@</span>
                      <input type="text" value={signupUsername} onChange={(event) => setSignupUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20))} placeholder="your_username" maxLength={20} autoCapitalize="none" autoCorrect="off" required className="w-full rounded-2xl border border-white/10 bg-black/40 py-3.5 pl-9 pr-4 text-sm font-semibold text-white placeholder-zinc-600 focus:border-violet-500 focus:outline-none" />
                    </div>
                    <p className={`text-xs ${signupUsernameStatus.status === 'available' ? 'text-emerald-400' : signupUsernameStatus.status === 'taken' ? 'text-rose-400' : 'text-zinc-500'}`}>{signupUsernameStatus.message}</p>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setEmailSignupStep('details')} className="rounded-2xl border border-white/10 px-4 py-3 text-xs font-bold text-zinc-300">Back</button>
                    <button type="submit" disabled={isPending || signupUsernameStatus.status !== 'available'} className="flex-1 rounded-2xl bg-violet-600 py-3.5 text-xs font-bold text-white disabled:opacity-40">{isPending ? 'Creating account…' : 'Create account'} <ArrowRight className="ml-2 inline h-4 w-4" /></button>
                  </div>
                </form>
              )}

              {/* Email Signup Form */}
              {signupMethod === 'email' && !emailOtpPending && emailSignupStep === 'details' && (
                <form onSubmit={handleEmailSignupSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-zinc-300">Display name</label>
                    <input
                      type="text"
                      value={signupName}
                      onChange={(e) => setSignupName(e.target.value)}
                      placeholder="e.g. Alex Morgan"
                      required
                      className="w-full px-4 py-3 bg-black/40 border border-white/10 rounded-2xl text-sm font-medium text-white placeholder-zinc-600 focus:outline-none focus:border-violet-500 transition-all"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-zinc-300">Phone number <span className="font-normal text-zinc-500">(optional)</span></label>
                    <input type="tel" autoComplete="tel" value={signupPhone} onChange={(e) => setSignupPhone(e.target.value)} placeholder="+234 800 000 0000" className="w-full rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-sm font-medium text-white placeholder-zinc-600 focus:border-violet-500 focus:outline-none" />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-zinc-300">Email Address</label>
                    <input
                      type="email"
                      value={signupEmail}
                      onChange={(e) => setSignupEmail(e.target.value)}
                      placeholder="name@example.com"
                      required
                      className="w-full px-4 py-3 bg-black/40 border border-white/10 rounded-2xl text-sm font-medium text-white placeholder-zinc-600 focus:outline-none focus:border-violet-500 transition-all"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-zinc-300">Password</label>
                    <div className="relative flex items-center">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={signupPassword}
                        onChange={(e) => setSignupPassword(e.target.value)}
                        placeholder="At least 8 characters"
                        required
                        className="w-full pl-4 pr-11 py-3 bg-black/40 border border-white/10 rounded-2xl text-sm font-medium text-white placeholder-zinc-600 focus:outline-none focus:border-violet-500 transition-all"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3.5 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>

                    {/* Strength Indicator */}
                    {signupPassword && (
                      <div className="space-y-1 pt-1">
                        <div className="w-full h-1 bg-white/10 rounded-full overflow-hidden">
                          <div 
                            className={`h-full transition-all duration-300 ${getPasswordStrength(signupPassword).color}`} 
                            style={{ width: `${getPasswordStrength(signupPassword).percent}%` }}
                          />
                        </div>
                        <span className="text-[10px] font-mono text-zinc-400">
                          Strength: {getPasswordStrength(signupPassword).label}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Terms Checkbox */}
                  <div className="flex items-start gap-2 pt-1">
                    <input
                      type="checkbox"
                      id="terms-signup"
                      checked={acceptedTerms}
                      onChange={(e) => setAcceptedTerms(e.target.checked)}
                      className="w-4 h-4 mt-0.5 rounded border-white/20 bg-black/40 text-violet-600 focus:ring-violet-500 cursor-pointer"
                    />
                    <label htmlFor="terms-signup" className="text-xs text-zinc-400 cursor-pointer select-none leading-normal">
                      I agree to Nexora's{' '}
                      <button
                        type="button"
                        onClick={() => setShowPolicyModal(true)}
                        className="text-violet-400 underline font-semibold"
                      >
                        Terms of Service
                      </button>{' '}
                      and Privacy Policy.
                    </label>
                  </div>

                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setEmailSignupStep('birthday')}
                      className="py-3 px-4 bg-white/5 hover:bg-white/10 text-zinc-300 font-bold rounded-2xl text-xs uppercase tracking-wider transition-all cursor-pointer"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={isPending}
                      className="flex-1 py-3.5 bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white font-bold rounded-2xl text-xs uppercase tracking-wider transition-all shadow-[0_4px_20px_rgba(139,92,246,0.3)] cursor-pointer disabled:opacity-50"
                    >
                      Create Account
                    </button>
                  </div>
                </form>
              )}

              {signupMethod === 'email' && emailOtpPending && (
                <form onSubmit={handleEmailOtpVerify} className="space-y-4">
                  <div className="space-y-2">
                    <h2 className="text-lg font-black text-white">Verify your email</h2>
                    <p className="text-sm leading-relaxed text-zinc-400">
                      Enter the 6-digit code we sent to <span className="font-semibold text-white">{signupEmail}</span>. The code expires in 10 minutes.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-zinc-300">Verification code</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={emailVerificationCode}
                      onChange={(event) => setEmailVerificationCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      maxLength={6}
                      required
                      className="w-full px-4 py-4 bg-black/40 border border-white/10 rounded-2xl text-center text-2xl font-black tracking-[0.45em] text-white placeholder-zinc-700 focus:outline-none focus:border-violet-500 transition-all"
                    />
                  </div>
                  <button type="submit" disabled={isPending || emailVerificationCode.length !== 6} className="w-full py-3.5 bg-violet-600 hover:bg-violet-500 text-white font-bold rounded-2xl text-xs uppercase tracking-wider transition-all disabled:opacity-50">
                    {isPending ? 'Verifying…' : 'Verify email and continue'}
                  </button>
                  <div className="flex items-center justify-between text-xs">
                    <button type="button" onClick={handleEmailOtpResend} disabled={isPending || otpCountdown > 0} className="text-violet-300 font-bold disabled:text-zinc-500">
                      {otpCountdown > 0 ? `Resend code in ${otpCountdown}s` : 'Resend code'}
                    </button>
                    <button type="button" onClick={() => { setEmailOtpPending(false); setEmailVerificationCode(''); setSignupMethod('email'); setEmailSignupStep('username'); }} className="text-zinc-400 hover:text-white">
                      Back
                    </button>
                  </div>
                </form>
              )}

              {/* Phone Signup / Auth Form */}
              {PHONE_AUTH_ENABLED && signupMethod === 'phone' && (
                <div className="space-y-4">
                  {!smsSent ? (
                    <form onSubmit={handlePhoneOtpRequest} className="space-y-4">
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-zinc-300">Country & Phone Number</label>

                        {/* Country Selector Button */}
                        <button
                          type="button"
                          onClick={() => setShowCountryPicker(true)}
                          className="w-full px-4 py-3 bg-black/40 border border-white/10 hover:border-white/20 rounded-2xl text-xs font-bold text-white flex items-center justify-between transition-all cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-base">{selectedCountry.flag}</span>
                            <span>{selectedCountry.name}</span>
                            <span className="text-violet-400 font-mono">({selectedCountry.code})</span>
                          </div>
                          <ChevronDown className="w-4 h-4 text-zinc-400" />
                        </button>

                        {/* Phone input */}
                        <div className="relative flex items-center mt-2">
                          <span className="absolute left-4 text-xs font-mono font-bold text-violet-400">
                            {selectedCountry.code}
                          </span>
                          <input
                            type="tel"
                            value={phoneNumber}
                            onChange={(e) => setPhoneNumber(e.target.value)}
                            placeholder="Mobile number"
                            required
                            className="w-full pl-16 pr-4 py-3.5 bg-black/40 border border-white/10 rounded-2xl text-sm font-medium text-white placeholder-zinc-600 focus:outline-none focus:border-violet-500 transition-all"
                          />
                        </div>
                      </div>

                      {/* Firebase Recaptcha Container */}
                      <div id="recaptcha-container"></div>

                      <div className="flex gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setSignupMethod('choose')}
                          className="py-3 px-4 bg-white/5 hover:bg-white/10 text-zinc-300 font-bold rounded-2xl text-xs uppercase tracking-wider transition-all cursor-pointer"
                        >
                          Back
                        </button>
                        <button
                          type="submit"
                          disabled={isPending}
                          className="flex-1 py-3.5 bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white font-bold rounded-2xl text-xs uppercase tracking-wider transition-all shadow-[0_4px_20px_rgba(139,92,246,0.3)] cursor-pointer disabled:opacity-50"
                        >
                          Send Code
                        </button>
                      </div>
                    </form>
                  ) : (
                    <form onSubmit={handlePhoneOtpVerify} className="space-y-4">
                      <div className="p-3 bg-violet-950/40 border border-white/10 rounded-2xl text-xs text-violet-200">
                        We sent a 6-digit code to <span className="font-bold text-white">{selectedCountry.code} {phoneNumber}</span>.
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-zinc-300">Enter Verification Code</label>
                        <input
                          type="text"
                          maxLength={6}
                          value={verificationCode}
                          onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ''))}
                          placeholder="──────"
                          required
                          className="w-full px-4 py-3.5 bg-black/40 border border-white/10 rounded-2xl text-center text-xl font-mono tracking-widest text-white placeholder-zinc-700 focus:outline-none focus:border-violet-500 transition-all"
                        />
                      </div>

                      <div className="flex items-center justify-between text-xs text-zinc-400">
                        {otpCountdown > 0 ? (
                          <span>Resend code in {otpCountdown}s</span>
                        ) : (
                          <button
                            type="button"
                            onClick={handlePhoneOtpRequest}
                            className="text-violet-400 font-bold hover:underline cursor-pointer"
                          >
                            Resend SMS Code
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSmsSent(false)}
                          className="text-zinc-400 hover:text-white transition-colors cursor-pointer"
                        >
                          Change number
                        </button>
                      </div>

                      <button
                        type="submit"
                        disabled={isPending}
                        className="w-full py-3.5 bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white font-bold rounded-2xl text-xs uppercase tracking-wider transition-all shadow-[0_4px_20px_rgba(139,92,246,0.3)] cursor-pointer disabled:opacity-50"
                      >
                        Verify & Continue
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ---------------- FORGOT PASSWORD MODE ---------------- */}
          {authMode === 'forgot_password' && (
            <form onSubmit={handleForgotPasswordSubmit} className="space-y-5">
              <div>
                <h1 className="text-2xl font-black text-white tracking-tight">Reset Password</h1>
                <p className="text-xs text-zinc-400 mt-1">
                  Enter your account email to receive a password reset link
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-zinc-300">Email Address</label>
                <input
                  type="email"
                  value={recoveryIdentifier}
                  onChange={(e) => setRecoveryIdentifier(e.target.value)}
                  placeholder="name@example.com"
                  required
                  className="w-full px-4 py-3.5 bg-black/40 border border-white/10 rounded-2xl text-sm font-medium text-white placeholder-zinc-600 focus:outline-none focus:border-violet-500 transition-all"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => switchAuthMode('login')}
                  className="py-3 px-4 bg-white/5 hover:bg-white/10 text-zinc-300 font-bold rounded-2xl text-xs uppercase tracking-wider transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="flex-1 py-3.5 bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 text-white font-bold rounded-2xl text-xs uppercase tracking-wider transition-all shadow-[0_4px_20px_rgba(139,92,246,0.3)] cursor-pointer disabled:opacity-50"
                >
                  Send Reset Link
                </button>
              </div>
            </form>
          )}
        </motion.div>
      </div>

      {/* Footer */}
      <div className="text-center z-10 py-2">
        <p className="text-[11px] text-zinc-500 font-mono">
          Nexora • The World's Living Social Platform © 2026
        </p>
      </div>

      {/* ---------------- GOOGLE ACCOUNT PICKER MODAL REMOVED ---------------- */}

      {/* ---------------- COUNTRY PICKER MODAL ---------------- */}
      <AnimatePresence>
        {showCountryPicker && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-sm bg-[#0a0718] border border-white/10 text-white rounded-3xl p-5 shadow-md flex flex-col max-h-[80vh]"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <h3 className="text-sm font-bold text-white">Select Country Code</h3>
                <button
                  onClick={() => setShowCountryPicker(false)}
                  className="p-1 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Country Filter Search */}
              <div className="relative my-3">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-3" />
                <input
                  type="text"
                  value={countrySearch}
                  onChange={(e) => setCountrySearch(e.target.value)}
                  placeholder="Search country..."
                  className="w-full pl-9 pr-3 py-2 bg-black/40 border border-white/10 rounded-xl text-xs font-medium text-white placeholder-zinc-600 focus:outline-none focus:border-violet-500"
                />
              </div>

              {/* Country List */}
              <div className="flex-1 overflow-y-auto space-y-1 pr-1 scrollbar-thin scrollbar-thumb-violet-600/30">
                {COUNTRIES
                  .filter(c => c.name.toLowerCase().includes(countrySearch.toLowerCase()) || c.code.includes(countrySearch))
                  .map((country, idx) => (
                    <button
                      key={idx}
                      onClick={() => {
                        setSelectedCountry(country);
                        setShowCountryPicker(false);
                      }}
                      className={`w-full p-2.5 rounded-xl flex items-center justify-between hover:bg-violet-600/20 text-xs font-bold transition-all cursor-pointer ${selectedCountry.name === country.name ? 'bg-violet-600/30 text-white' : 'text-zinc-300'}`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="text-base">{country.flag}</span>
                        <span>{country.name}</span>
                      </div>
                      <span className="font-mono text-violet-400">{country.code}</span>
                    </button>
                  ))}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ---------------- TERMS & PRIVACY POLICY MODAL ---------------- */}
      <AnimatePresence>
        {showPolicyModal && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-lg bg-[#0a0718] border border-white/10 text-white rounded-3xl p-6 shadow-md flex flex-col max-h-[85vh]"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setPolicyTab('terms')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${policyTab === 'terms' ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'}`}
                  >
                    Terms of Service
                  </button>
                  <button
                    onClick={() => setPolicyTab('privacy')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${policyTab === 'privacy' ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'}`}
                  >
                    Privacy Policy
                  </button>
                </div>
                <button
                  onClick={() => setShowPolicyModal(false)}
                  className="p-1 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto py-4 space-y-4 text-xs text-zinc-300 leading-relaxed font-sans scrollbar-thin scrollbar-thumb-violet-600/30">
                {policyTab === 'terms' ? (
                  <div className="space-y-3">
                    <h3 className="text-sm font-bold text-white">Nexora Terms of Service</h3>
                    <p>Welcome to Nexora. By creating an account or using our application, you agree to these terms. NEXORA is a social network where people share posts, discover new things and connect with others around the world.</p>
                    <p className="font-bold text-white">1. Account Security</p>
                    <p>You are responsible for safeguarding your credentials and account access.</p>
                    <p className="font-bold text-white">2. Content Ownership</p>
                    <p>You retain ownership of the content you share on Nexora, while granting Nexora a license to host and display it.</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <h3 className="text-sm font-bold text-white">Nexora Privacy Policy</h3>
                    <p>Your privacy is central to Nexora. We protect your personal data and do not sell user information to third parties.</p>
                    <p className="font-bold text-white">1. Information We Collect</p>
                    <p>We collect profile details, account credentials, and platform activity to provide a tailored recommendation experience.</p>
                    <p className="font-bold text-white">2. Data Security</p>
                    <p>We implement industry-standard encryption and security controls to safeguard your account information.</p>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-white/10 text-right">
                <button
                  onClick={() => setShowPolicyModal(false)}
                  className="px-5 py-2.5 bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold rounded-xl transition-all cursor-pointer"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
