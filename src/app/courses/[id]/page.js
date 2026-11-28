'use client';

import React, { useState, useEffect, useRef, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { evaluateCourseLockStatus } from '@/lib/courseLockUtils';
import { ChevronLeft, CheckCircle, Circle, Play, Pause, Maximize2, ArrowLeft, ArrowRight, Clock, Award, X, BookOpen, Volume2, VolumeX, Volume1, Settings, Lock } from 'lucide-react';
import 'plyr/dist/plyr.css';

export default function CoursePlayerPage({ params }) {
  const unwrappedParams = use(params);
  const courseId = unwrappedParams.id;
  const router = useRouter();
  
  // Auth state
  const [user, setUser] = useState(null);
  
  // Course/Lessons data
  const [course, setCourse] = useState(null);
  const [modules, setModules] = useState([]);
  const [lessons, setLessons] = useState([]);
  const [currentLesson, setCurrentLesson] = useState(null);
  
  // Tracking progress & times
  const [completedLessons, setCompletedLessons] = useState(new Set());
  const [lessonsProgress, setLessonsProgress] = useState({});
  const [resumeNotice, setResumeNotice] = useState(null);
  const [lessonWatchTimes, setLessonWatchTimes] = useState({}); // lessonId -> seconds
  
  // UI states
  const [loading, setLoading] = useState(true);
  const [lockInfo, setLockInfo] = useState({ isLocked: false, reason: '' });
  const [sidebarOpen, setSidebarOpen] = useState(false); // closed by default
  const [isMobile, setIsMobile] = useState(false);
  const [playerCurrentTime, setPlayerCurrentTime] = useState(0);
  const [isPlayingState, setIsPlayingState] = useState(false);
  const [showCustomControls, setShowCustomControls] = useState(true);
  const [playerVolume, setPlayerVolume] = useState(1);
  const [isMutedState, setIsMutedState] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [showSpeedOptions, setShowSpeedOptions] = useState(false);
  const controlsTimeoutRef = useRef(null);

  // Swipe gesture refs
  const touchStartXRef = useRef(null);
  const mainSectionRef = useRef(null);

  // Video player & tracking refs
  const videoContainerRef = useRef(null);
  const playerRef = useRef(null);
  const asideRef = useRef(null);
  const sidebarScrollRef = useRef(null);
  
  // We keep tracking seconds in refs to avoid React state closures during intervals/event listeners
  const secondsSessionRef = useRef(0); 
  const currentLessonIdRef = useRef(null);
  const userIdRef = useRef(null);
  const initialWatchTimeRef = useRef(0);
  const trackingIntervalRef = useRef(null);
  const lessonsProgressRef = useRef({});

  const completedLessonsRef = useRef(new Set());

  useEffect(() => {
    completedLessonsRef.current = completedLessons;
  }, [completedLessons]);

  useEffect(() => {
    lessonsProgressRef.current = lessonsProgress;
  }, [lessonsProgress]);

  const sidebarOpenRef = useRef(sidebarOpen);
  useEffect(() => {
    sidebarOpenRef.current = sidebarOpen;
  }, [sidebarOpen]);

  // Handle browser back button navigation: Return to Course Menu if menu is closed
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Push history state to capture back button
    window.history.pushState({ inCoursePage: true }, '');

    const handlePopState = (e) => {
      if (!sidebarOpenRef.current) {
        // If menu is closed, browser back button opens Course Menu instead of quitting to dashboard
        setSidebarOpen(true);
        window.history.pushState({ inCoursePage: true }, '');
      } else {
        // If menu is already open, browser back button exits back to dashboard
        router.push('/dashboard');
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [router]);

  // Detect mobile — but keep sidebar open on first load regardless
  useEffect(() => {
    const checkMobile = () => {
      const mobile = window.innerWidth <= 768;
      setIsMobile(mobile);
      // Only auto-close if resizing DOWN to mobile mid-session (not on initial load)
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Swipe gesture handlers
  const handleTouchStart = (e) => {
    touchStartXRef.current = e.touches[0].clientX;
  };

  const handleTouchEnd = (e) => {
    if (touchStartXRef.current === null) return;
    const deltaX = e.changedTouches[0].clientX - touchStartXRef.current;
    touchStartXRef.current = null;
    // Swipe right (>50px) → open sidebar
    if (deltaX > 50 && !sidebarOpen) {
      setSidebarOpen(true);
    }
    // Swipe left (>50px) → close sidebar
    if (deltaX < -50 && sidebarOpen) {
      setSidebarOpen(false);
    }
  };

  // 1. Fetch Course Data & Setup Auth
  useEffect(() => {
    const initData = async () => {
      setLoading(true);
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) {
        router.push('/');
        return;
      }
      setUser(session.user);
      userIdRef.current = session.user.id;

      try {
        // Fetch course, modules, lessons
        const { data: courseData } = await supabase.from('courses').select('*').eq('id', courseId).single();
        if (!courseData) {
          router.push('/dashboard');
          return;
        }

        const { data: profile } = await supabase.from('profiles').select('role').eq('id', session.user.id).single();
        const lockEval = evaluateCourseLockStatus(courseData, session.user.id, profile?.role || 'user');
        setLockInfo(lockEval);

        setCourse(courseData);

        if (lockEval.isLocked) {
          setLoading(false);
          return;
        }

        // Fetch modules and lessons
        const { data: modulesData } = await supabase.from('modules').select('*').eq('course_id', courseId);
        const sortedModules = modulesData ? modulesData.sort((a, b) => a.sort_order - b.sort_order) : [];
        setModules(sortedModules);

        let allLessons = [];
        if (sortedModules.length > 0) {
          const moduleIds = sortedModules.map(m => m.id);
          const { data: lessonsData } = await supabase.from('lessons').select('*').in('module_id', moduleIds);
          allLessons = lessonsData ? lessonsData.sort((a, b) => a.sort_order - b.sort_order) : [];
        }
        setLessons(allLessons);

        // Fetch User Progress
        const { data: progressData } = await supabase.from('user_progress').select('*').eq('user_id', session.user.id);
        const completedSet = new Set(
          progressData ? progressData.filter(p => p.completed).map(p => p.lesson_id) : []
        );
        setCompletedLessons(completedSet);

        const progressMap = {};
        if (progressData) {
          progressData.forEach(p => {
            progressMap[p.lesson_id] = p;
          });
        }
        setLessonsProgress(progressMap);

        // Fetch Time Tracking Logs
        const { data: timeLogsData } = await supabase.from('time_tracking_logs').select('*').eq('user_id', session.user.id);
        const watchTimesMap = {};
        if (timeLogsData) {
          timeLogsData.forEach(log => {
            watchTimesMap[log.lesson_id] = log.seconds_watched;
          });
        }
        setLessonWatchTimes(watchTimesMap);

        // Select initial lesson (first uncompleted or first lesson)
        let selectedLesson = null;
        if (allLessons.length > 0) {
          selectedLesson = allLessons.find(l => !completedSet.has(l.id)) || allLessons[0];
        }
        setCurrentLesson(selectedLesson);
      } catch (err) {
        console.error('Error fetching course player data:', err);
      } finally {
        setLoading(false);
      }
    };

    initData();
  }, [courseId, router]);

  // Live Lock Eviction Polling Effect
  useEffect(() => {
    if (!user || !course || lockInfo.isLocked) return;

    const interval = setInterval(async () => {
      try {
        const { data: latestCourse } = await supabase.from('courses').select('*').eq('id', courseId).single();
        if (latestCourse) {
          const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single();
          const evalStatus = evaluateCourseLockStatus(latestCourse, user.id, profile?.role || 'user');
          if (evalStatus.isLocked) {
            if (playerRef.current) {
              try { playerRef.current.pause(); } catch (e) {}
            }
            flushWatchTimeSync();
            setLockInfo(evalStatus);
          }
        }
      } catch (err) {
        console.error('Error checking live lock status:', err);
      }
    }, 10000);

    return () => clearInterval(interval);
  }, [user, course, courseId, lockInfo.isLocked]);

  // Lock background page scroll when course menu sidebar is open (Desktop & Mobile)
  useEffect(() => {
    if (sidebarOpen) {
      document.body.style.overflow = 'hidden';
      if (mainSectionRef.current) {
        mainSectionRef.current.style.overflow = 'hidden';
      }
    } else {
      document.body.style.overflow = '';
      if (mainSectionRef.current) {
        mainSectionRef.current.style.overflow = 'auto';
      }
    }
    return () => {
      document.body.style.overflow = '';
      if (mainSectionRef.current) {
        mainSectionRef.current.style.overflow = 'auto';
      }
    };
  }, [sidebarOpen]);

  // Dedicated Non-Passive Wheel & Touchpad Listener for Course Sidebar (Laptop Web & Mobile)
  useEffect(() => {
    const asideEl = asideRef.current;
    const scrollEl = sidebarScrollRef.current;
    if (!asideEl || !scrollEl || !sidebarOpen) return;

    const handleAsideWheel = (e) => {
      const isInsideScrollable = scrollEl.contains(e.target);

      if (isInsideScrollable) {
        // Prevent touchpad gesture & scroll chaining from escaping sidebar when reaching boundaries
        const isAtTop = scrollEl.scrollTop <= 0 && e.deltaY < 0;
        const isAtBottom = (scrollEl.scrollHeight - scrollEl.clientHeight - scrollEl.scrollTop) <= 1 && e.deltaY > 0;

        if (isAtTop || isAtBottom) {
          e.preventDefault();
        }
        e.stopPropagation();
      } else {
        // Hovering over sidebar header or background: delegate scroll directly to modules list!
        e.preventDefault();
        e.stopPropagation();
        scrollEl.scrollTop += e.deltaY;
      }
    };

    asideEl.addEventListener('wheel', handleAsideWheel, { passive: false });
    return () => {
      asideEl.removeEventListener('wheel', handleAsideWheel);
    };
  }, [sidebarOpen]);

  // Update refs when active lesson or user changes
  useEffect(() => {
    if (currentLesson) {
      // Flush previous lesson watch time if switching lessons
      if (currentLessonIdRef.current && currentLessonIdRef.current !== currentLesson.id) {
        flushWatchTimeSync();
      }
      
      currentLessonIdRef.current = currentLesson.id;
      secondsSessionRef.current = 0;
      initialWatchTimeRef.current = lessonWatchTimes[currentLesson.id] || 0;
    }
  }, [currentLesson]);

  // 2. Initialize Plyr.js Player
  useEffect(() => {
    if (!currentLesson || typeof window === 'undefined') return;

    let active = true;
    let playerInstance = null;

    import('plyr').then((module) => {
      if (!active) return;
      const PlyrClass = module.default || module;

      // Clear previous player instance if exists
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch (e) {}
      }

      const playerContainer = videoContainerRef.current;
      if (!playerContainer) return;

      const isClip = (currentLesson.start_time > 0 || currentLesson.end_time > 0);

      // Create iframe/video source markup dynamically based on source type
      playerContainer.innerHTML = '';
      const wrapper = document.createElement('div');
      
      if (currentLesson.video_source === 'youtube') {
        wrapper.className = 'plyr__video-embed';
        wrapper.style.width = '100%';
        wrapper.style.height = '100%';
        const iframe = document.createElement('iframe');
        let embedUrl = `https://www.youtube.com/embed/${currentLesson.video_url}?controls=0&iv_load_policy=3&modestbranding=1&playsinline=1&showinfo=0&rel=0&enablejsapi=1`;
        if (currentLesson.start_time && currentLesson.start_time > 0) {
          embedUrl += `&start=${currentLesson.start_time}`;
        }
        if (currentLesson.end_time && currentLesson.end_time > 0) {
          embedUrl += `&end=${currentLesson.end_time}`;
        }
        iframe.src = embedUrl;
        iframe.allowFullscreen = true;
        iframe.allow = 'autoplay; encrypted-media';
        wrapper.appendChild(iframe);
      } else {
        // Fallback for Google Drive or raw MP4 files
        const video = document.createElement('video');
        video.controls = true;
        video.playsInline = true;
        const source = document.createElement('source');
        source.src = currentLesson.video_url;
        source.type = 'video/mp4';
        video.appendChild(source);
        wrapper.appendChild(video);
      }
      
      playerContainer.appendChild(wrapper);

      // Clear any legacy global Plyr local storage keys that cause speed bleed across videos
      if (typeof window !== 'undefined') {
        try {
          localStorage.removeItem('plyr');
          localStorage.removeItem('plyr-speed');
        } catch (e) {}
      }

      // Initialize Plyr with controls disabled so custom LMS control bar renders cleanly for all videos
      playerInstance = new PlyrClass(wrapper, {
        controls: [],
        storage: { enabled: false },
        youtube: { noCookie: true, rel: 0, showinfo: 0, iv_load_policy: 3, modestbranding: 1 }
      });

      playerRef.current = playerInstance;

      // Setup Video Event Listeners for Time Tracking & Resume
      playerInstance.on('ready', () => {
        // Apply user-specific and video-specific playback speed
        const activeUserId = userIdRef.current;
        const activeLessonId = currentLessonIdRef.current;
        let initialSpeed = 1;
        if (activeUserId && activeLessonId && typeof window !== 'undefined') {
          const savedSpeedStr = localStorage.getItem(`myide_speed_${activeUserId}_${activeLessonId}`);
          const parsed = savedSpeedStr ? parseFloat(savedSpeedStr) : 1;
          if (parsed && !isNaN(parsed) && parsed > 0) {
            initialSpeed = parsed;
          }
        }
        try {
          playerInstance.speed = initialSpeed;
          setPlaybackSpeed(initialSpeed);
        } catch (e) {}

        const savedProgress = lessonsProgressRef.current[currentLesson.id];
        if (savedProgress && savedProgress.last_position > 0) {
          const targetTime = savedProgress.last_position;
          playerInstance.currentTime = targetTime;
          showResumeNotification(targetTime);
        } else if (currentLesson.start_time && currentLesson.start_time > 0) {
          playerInstance.currentTime = currentLesson.start_time;
        }
      });

      playerInstance.on('timeupdate', () => {
        const curTime = playerInstance.currentTime || 0;
        const startBound = currentLesson.start_time || 0;
        const endBound = currentLesson.end_time || 0;

        if (startBound > 0 && curTime < startBound) {
          playerInstance.currentTime = startBound;
        }

        if (endBound > 0 && curTime >= endBound) {
          playerInstance.currentTime = endBound;
          try {
            playerInstance.pause();
          } catch (e) {}
          setIsPlayingState(false);
          stopTracking();
          markLessonAsComplete(currentLesson.id);
        }

        setPlayerCurrentTime(curTime);
      });

      playerInstance.on('playing', () => {
        setIsPlayingState(true);
        startTracking();
      });

      playerInstance.on('pause', () => {
        setIsPlayingState(false);
        stopTracking();
        saveLastPosition(playerInstance.currentTime);
      });

      playerInstance.on('ended', () => {
        stopTracking();
        markLessonAsComplete(currentLesson.id);
        saveLastPosition(0);
      });
    }).catch((e) => {
      console.error('Failed to import Plyr', e);
    });

    return () => {
      active = false;
      if (playerInstance) {
        try {
          playerInstance.destroy();
        } catch (e) {}
      } else if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch (e) {}
      }
      stopTracking();
    };
  }, [currentLesson]);

  // 4. Tab Visibility & Window Focus Event Listeners
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        // Tab switched -> Pause player and stop tracking
        if (playerRef.current && playerRef.current.playing) {
          playerRef.current.pause();
        }
        stopTracking();
      }
    };

    const handleWindowBlur = () => {
      // Window lost focus -> Pause player and stop tracking
      if (playerRef.current && playerRef.current.playing) {
        playerRef.current.pause();
      }
      stopTracking();
    };

    window.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('beforeunload', flushWatchTimeSync);

    return () => {
      window.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('beforeunload', flushWatchTimeSync);
      // Ensure we flush on component unmount
      flushWatchTimeSync();
    };
  }, []);

  // 5. Active Time Tracking Logic
  const startTracking = () => {
    if (trackingIntervalRef.current) return;
    
    trackingIntervalRef.current = setInterval(() => {
      secondsSessionRef.current += 1;
      
      // Update local UI states for watch times
      const activeLessonId = currentLessonIdRef.current;
      setLessonWatchTimes(prev => ({
        ...prev,
        [activeLessonId]: (prev[activeLessonId] || 0) + 1
      }));

      // Flush to database every 10 seconds
      if (secondsSessionRef.current % 10 === 0) {
        flushWatchTime();
        if (playerRef.current) {
          saveLastPosition(playerRef.current.currentTime);
        }
      }
    }, 1000);
  };

  const stopTracking = () => {
    if (trackingIntervalRef.current) {
      clearInterval(trackingIntervalRef.current);
      trackingIntervalRef.current = null;
    }
    // Flush tracking log when user stops
    flushWatchTime();
  };

  const flushWatchTime = async () => {
    const activeLessonId = currentLessonIdRef.current;
    const userId = userIdRef.current;
    if (!activeLessonId || !userId) return;

    const sessionSeconds = secondsSessionRef.current;
    if (sessionSeconds === 0) return;

    const accumulatedTotal = initialWatchTimeRef.current + sessionSeconds;

    try {
      const { error } = await supabase.from('time_tracking_logs').upsert({
        user_id: userId,
        lesson_id: activeLessonId,
        seconds_watched: accumulatedTotal,
        last_tracked_at: new Date().toISOString()
      });
      if (error) {
        console.error('Error saving time tracking log:', error.message || error);
      }
    } catch (err) {
      console.error('Error saving time tracking log:', err);
    }
  };

  const handleTogglePlayPause = () => {
    if (!playerRef.current) return;

    const curTime = playerRef.current.currentTime || 0;
    const startBound = currentLesson?.start_time || 0;
    const endBound = currentLesson?.end_time || 0;

    // If at or past the clip end, reset cleanly to startBound before playing
    if (endBound > 0 && curTime >= endBound - 0.5) {
      playerRef.current.currentTime = startBound;
      try {
        playerRef.current.play();
        setIsPlayingState(true);
      } catch (e) {}
      return;
    }

    try {
      if (isPlayingState) {
        playerRef.current.pause();
        setIsPlayingState(false);
      } else {
        playerRef.current.play();
        setIsPlayingState(true);
      }
    } catch (e) {
      console.warn('Error toggling play/pause:', e);
    }
  };

  const handleMouseMovePlayer = () => {
    setShowCustomControls(true);
    if (controlsTimeoutRef.current) {
      clearTimeout(controlsTimeoutRef.current);
    }
    if (isPlayingState) {
      controlsTimeoutRef.current = setTimeout(() => {
        setShowCustomControls(false);
      }, 2500);
    }
  };

  const handleMouseLeavePlayer = () => {
    if (isPlayingState) {
      setShowCustomControls(false);
    }
  };

  const showResumeNotification = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    const timeString = `${mins}:${secs.toString().padStart(2, '0')}`;
    setResumeNotice(`Resumed from ${timeString}`);
    setTimeout(() => {
      setResumeNotice(null);
    }, 4000);
  };

  const formatSecondsToTime = (totalSeconds) => {
    if (!totalSeconds || totalSeconds <= 0) return '00:00';
    const total = Math.floor(totalSeconds);
    const hrs = Math.floor(total / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    
    if (hrs > 0) {
      return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const formatLessonDuration = (durationVal) => {
    if (!durationVal || durationVal <= 0) return '0 secs';
    const totalSecs = Math.round(durationVal);
    const hrs = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;

    if (hrs > 0) {
      if (mins === 0 && secs === 0) return `${hrs} hr${hrs > 1 ? 's' : ''}`;
      if (secs === 0) return `${hrs} hr${hrs > 1 ? 's' : ''} ${mins} min${mins > 1 ? 's' : ''}`;
      return `${hrs} hr${hrs > 1 ? 's' : ''} ${mins}m ${secs}s`;
    }
    if (mins > 0) {
      if (secs === 0) return `${mins} min${mins > 1 ? 's' : ''}`;
      return `${mins} min ${secs} sec`;
    }
    return `${secs} sec${secs > 1 ? 's' : ''}`;
  };

  const saveLastPosition = async (positionSeconds) => {
    const lessonId = currentLessonIdRef.current;
    if (!lessonId || !user) return;

    const rawPos = (typeof positionSeconds === 'number' && !isNaN(positionSeconds)) ? positionSeconds : 0;
    const position = Math.max(0, Math.round(rawPos));

    setLessonsProgress(prev => ({
      ...prev,
      [lessonId]: {
        ...prev[lessonId],
        last_position: position
      }
    }));

    try {
      const { error } = await supabase.from('user_progress').upsert({
        user_id: user.id,
        lesson_id: lessonId,
        last_position: position,
        completed: completedLessonsRef.current.has(lessonId)
      }, { onConflict: 'user_id,lesson_id' });
      if (error) {
        console.error('Error saving last playback position:', error.message || error);
      }
    } catch (err) {
      console.error('Error saving last playback position:', err);
    }
  };

  // Synchronous flush for beforeunload / unmount events
  const flushWatchTimeSync = async () => {
    const activeLessonId = currentLessonIdRef.current;
    const userId = userIdRef.current;
    const sessionSeconds = secondsSessionRef.current;
    
    if (!activeLessonId || !userId) return;

    // Verify active session matches target userId before sending updates
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const activeAuthUserId = sessionData?.session?.user?.id;
      if (!activeAuthUserId || activeAuthUserId !== userId) return;
    } catch (e) {
      return;
    }

    if (sessionSeconds > 0) {
      const accumulatedTotal = initialWatchTimeRef.current + sessionSeconds;
      supabase.from('time_tracking_logs').upsert({
        user_id: userId,
        lesson_id: activeLessonId,
        seconds_watched: accumulatedTotal,
        last_tracked_at: new Date().toISOString()
      }, { onConflict: 'user_id,lesson_id' }).then(({ error }) => {
        if (error && !error.message?.includes('row-level security')) {
          console.error('Sync error saving watch time:', error.message || error);
        }
      });
    }

    if (playerRef.current) {
      let rawPos = 0;
      try {
        rawPos = playerRef.current.currentTime;
      } catch (e) {}
      const position = (typeof rawPos === 'number' && !isNaN(rawPos)) ? Math.max(0, Math.round(rawPos)) : 0;

      supabase.from('user_progress').upsert({
        user_id: userId,
        lesson_id: activeLessonId,
        last_position: position,
        completed: completedLessonsRef.current.has(activeLessonId)
      }, { onConflict: 'user_id,lesson_id' }).then(({ error }) => {
        if (error && !error.message?.includes('row-level security')) {
          console.error('Sync error saving last position:', error.message || error);
        }
      });
    }
  };

  // 6. Complete Lesson Handlers
  const markLessonAsComplete = async (lessonId) => {
    if (!user || !lessonId) return;
    
    const newCompleted = new Set(completedLessonsRef.current);
    if (newCompleted.has(lessonId)) return; // Already marked complete

    newCompleted.add(lessonId);
    setCompletedLessons(newCompleted);

    setLessonsProgress(prev => ({
      ...prev,
      [lessonId]: {
        ...prev[lessonId],
        completed: true,
        completed_at: new Date().toISOString()
      }
    }));

    try {
      await supabase.from('user_progress').upsert({
        user_id: user.id,
        lesson_id: lessonId,
        completed: true,
        completed_at: new Date().toISOString(),
        last_position: lessonsProgressRef.current[lessonId]?.last_position ?? 0
      }, { onConflict: 'user_id,lesson_id' });
    } catch (err) {
      console.error('Error marking lesson complete:', err);
    }
  };

  const handleMarkComplete = async (lessonId) => {
    if (!user) return;
    
    const newCompleted = new Set(completedLessons);
    const isNowCompleted = !newCompleted.has(lessonId);
    
    if (isNowCompleted) {
      newCompleted.add(lessonId);
    } else {
      newCompleted.delete(lessonId);
    }
    
    setCompletedLessons(newCompleted);

    setLessonsProgress(prev => ({
      ...prev,
      [lessonId]: {
        ...prev[lessonId],
        completed: isNowCompleted,
        completed_at: isNowCompleted ? new Date().toISOString() : null
      }
    }));

    try {
      await supabase.from('user_progress').upsert({
        user_id: user.id,
        lesson_id: lessonId,
        completed: isNowCompleted,
        completed_at: isNowCompleted ? new Date().toISOString() : null,
        last_position: lessonsProgressRef.current[lessonId]?.last_position ?? 0
      }, { onConflict: 'user_id,lesson_id' });
    } catch (err) {
      console.error('Error updating progress:', err);
    }
  };

  // Navigation: Next & Prev Lesson
  const navigateLesson = (direction) => {
    if (!currentLesson) return;
    
    const currentIndex = lessons.findIndex(l => l.id === currentLesson.id);
    if (currentIndex === -1) return;
    
    let nextIndex = currentIndex + (direction === 'next' ? 1 : -1);
    if (nextIndex >= 0 && nextIndex < lessons.length) {
      setCurrentLesson(lessons[nextIndex]);
    }
  };

  const getLessonProgressPercentage = () => {
    if (!lessons || lessons.length === 0) return 0;
    const courseLessonIds = lessons.map(l => l.id);
    const completedCount = courseLessonIds.filter(id => completedLessons.has(id)).length;
    return Math.min(100, Math.round((completedCount / lessons.length) * 100));
  };

  if (loading) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
          <div style={{ width: '40px', height: '40px', border: '3px solid var(--card-border)', borderTopColor: 'var(--accent)', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
          <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Loading Course Player...</span>
        </div>
      </div>
    );
  }

  if (lockInfo.isLocked) {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '75vh', padding: '32px 24px', textAlign: 'center' }} className="animate-fade-in">
        <div style={{ background: 'rgba(239, 68, 68, 0.1)', padding: '24px', borderRadius: '50%', marginBottom: '20px', border: '1px solid rgba(239, 68, 68, 0.25)', boxShadow: '0 8px 24px rgba(239,68,68,0.15)' }}>
          <Lock size={48} color="#ef4444" />
        </div>
        <h1 style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--foreground)', marginBottom: '10px' }}>
          Course Locked by Admin
        </h1>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', maxWidth: '500px', lineHeight: 1.6, marginBottom: '28px' }}>
          {lockInfo.reason || 'This course has been locked by the administrator and is no longer accessible.'}
        </p>
        <Link 
          href="/dashboard" 
          style={{ 
            padding: '12px 28px', 
            borderRadius: 'var(--border-radius-sm)', 
            background: 'var(--accent)', 
            color: 'var(--primary-button-text)', 
            fontWeight: 700, 
            fontSize: '0.9rem',
            textDecoration: 'none',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <ArrowLeft size={16} />
          Return to Dashboard
        </Link>
      </div>
    );
  }

  const currentLessonIndex = lessons.findIndex(l => l.id === currentLesson?.id);

  return (
    <div 
      className="course-player-layout" 
      style={{ flex: 1, display: 'flex', height: 'calc(100vh - 70px)', overflow: 'hidden', position: 'relative' }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      
      {/* Mobile Sidebar Overlay Backdrop */}
      {isMobile && sidebarOpen && (
        <div 
          className="course-player-sidebar-overlay active"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      
      {/* Sidebar Navigation */}
      <aside 
        ref={asideRef}
        className={`glass course-player-sidebar${sidebarOpen ? (isMobile ? ' mobile-open' : '') : ''}`}
        style={{
          width: sidebarOpen && !isMobile ? '320px' : isMobile ? undefined : '0px',
          height: '100%',
          maxHeight: '100%',
          borderRight: '1px solid var(--card-border)',
          display: 'flex',
          flexDirection: 'column',
          transition: 'var(--transition-smooth)',
          overflow: 'hidden',
          zIndex: isMobile ? 9999 : 10,
          background: 'var(--card-bg)'
        }}
      >
        {/* Sidebar Header */}
        <div style={{ padding: '20px 20px 16px 20px', borderBottom: '1px solid var(--card-border)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {/* Top row: back link + close button (mobile) */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Link href="/dashboard" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 600 }}>
              <ChevronLeft size={16} />
              Back to Dashboard
            </Link>
            {/* Close button uses the accent color */}
            <button
              onClick={() => setSidebarOpen(false)}
              aria-label="Close course menu"
              style={{
                background: 'var(--accent-faint)',
                border: '1px solid var(--accent)',
                borderRadius: 'var(--border-radius-sm)',
                padding: '4px 10px',
                color: 'var(--accent-text)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                fontSize: '0.75rem',
                fontWeight: 700,
                transition: 'var(--transition-smooth)'
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--accent)'; e.currentTarget.style.color = 'var(--primary-button-text)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--accent-faint)'; e.currentTarget.style.color = 'var(--accent-text)'; }}
            >
              <X size={14} />
              Close
            </button>
          </div>
          <div>
            <h2 style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--foreground)', lineHeight: 1.2 }}>{course?.title}</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '10px' }}>
              <div style={{ flex: 1, height: '4px', background: 'rgba(212,172,144,0.1)', borderRadius: '2px', overflow: 'hidden' }}>
                <div style={{ width: `${getLessonProgressPercentage()}%`, height: '100%', background: 'var(--accent)', borderRadius: '2px' }} />
              </div>
              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--accent-text)' }}>{getLessonProgressPercentage()}%</span>
            </div>
          </div>
        </div>

        {/* Modules & Lessons List */}
        <div ref={sidebarScrollRef} style={{ flex: '1 1 0%', minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch', padding: '16px 8px' }}>
          {modules.map(mod => {
            const moduleLessons = lessons.filter(l => l.module_id === mod.id);
            if (moduleLessons.length === 0) return null;

            return (
              <div key={mod.id} style={{ marginBottom: '24px' }}>
                <h3 style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-muted)', letterSpacing: '0.05em', padding: '0 12px 8px 12px' }}>
                  {mod.title}
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  {moduleLessons.map(lesson => {
                    const isActive = currentLesson?.id === lesson.id;
                    const isCompleted = completedLessons.has(lesson.id);
                    const timeSpent = lessonWatchTimes[lesson.id] || 0;
                    
                    return (
                      <button
                        key={lesson.id}
                        onClick={() => {
                          setCurrentLesson(lesson);
                          if (isMobile || (typeof window !== 'undefined' && window.innerWidth <= 768)) {
                            setSidebarOpen(false);
                          }
                        }}
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          padding: '12px 12px',
                          borderRadius: 'var(--border-radius-sm)',
                          border: 'none',
                          background: isActive ? 'var(--accent-faint)' : 'transparent',
                          color: 'var(--foreground)',
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '10px',
                          transition: 'var(--transition-smooth)'
                        }}
                        onMouseEnter={(e) => {
                          if (!isActive) e.currentTarget.style.background = 'rgba(212, 172, 144, 0.04)';
                        }}
                        onMouseLeave={(e) => {
                          if (!isActive) e.currentTarget.style.background = 'transparent';
                        }}
                      >
                        <div onClick={(e) => { e.stopPropagation(); handleMarkComplete(lesson.id); }} style={{ cursor: 'pointer', marginTop: '2px', color: isCompleted ? 'var(--accent-text)' : 'var(--text-muted)' }}>
                          {isCompleted ? <CheckCircle size={18} fill="var(--accent-faint)" /> : <Circle size={18} />}
                        </div>
                        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          <span style={{ fontSize: '0.88rem', fontWeight: isActive ? 700 : 500, lineHeight: 1.3 }}>
                            {lesson.title}
                          </span>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <Clock size={10} />
                            {formatLessonDuration(lesson.duration)}
                            {timeSpent > 0 && (
                              <span style={{ color: 'var(--accent-text)', fontWeight: 600 }}>
                                • Watched {Math.floor(timeSpent / 60)}m
                              </span>
                            )}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Main Player Screen */}
      <section 
        ref={mainSectionRef}
        className="course-player-main" 
        style={{ flex: 1, display: 'flex', flexDirection: 'column', overflowY: 'auto', background: 'rgba(212,172,144,0.01)' }}
      >
        
        {/* Header Toggle */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '12px 20px', borderBottom: '1px solid var(--card-border)', background: 'var(--background)' }}>
          {!sidebarOpen && (
            <button 
              onClick={() => setSidebarOpen(true)}
              style={{
                background: 'var(--accent)',
                border: '1px solid var(--card-border)',
                padding: '8px 14px',
                borderRadius: 'var(--border-radius-sm)',
                fontSize: '0.8rem',
                fontWeight: 700,
                color: 'var(--primary-button-text)',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                transition: 'var(--transition-smooth)',
                flexShrink: 0,
                cursor: 'pointer'
              }}
            >
              <BookOpen size={14} />
              Course Menu
            </button>
          )}
          
          <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <span style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>
              Lesson {currentLessonIndex + 1} of {lessons.length}
            </span>
            <h1 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--foreground)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {currentLesson?.title}
            </h1>
          </div>
        </div>

        {/* Video Area & Player Container */}
        <div style={{ padding: '24px', flex: 1, display: 'flex', flexDirection: 'column', gap: '24px', maxWidth: '1000px', width: '100%', margin: '0 auto' }}>
          
          {/* Branded Player Wrapper with Unified LMS Custom Control Bar */}
          <div 
            onMouseMove={handleMouseMovePlayer}
            onMouseEnter={handleMouseMovePlayer}
            onMouseLeave={handleMouseLeavePlayer}
            className="lms-player-active"
            style={{ 
              position: 'relative', 
              width: '100%', 
              borderRadius: 'var(--border-radius-md)', 
              overflow: 'hidden',
              boxShadow: '0 12px 40px var(--shadow)',
              background: '#000',
              aspectRatio: '16/9'
            }}
          >
            <style>{`
              .lms-player-active .plyr__controls {
                display: none !important;
              }
            `}</style>
            <div ref={videoContainerRef} style={{ width: '100%', height: '100%' }} />
            
            {/* Transparent Mouse-Tracker & Click-to-Play Overlay */}
            <div 
              onMouseMove={handleMouseMovePlayer}
              onMouseEnter={handleMouseMovePlayer}
              onClick={handleTogglePlayPause}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                bottom: '50px',
                cursor: (showCustomControls || !isPlayingState) ? 'pointer' : 'none',
                zIndex: 80
              }}
            />
            
            {/* Custom Bounded LMS Player Control Bar (Active for All Videos) */}
            {(() => {
              const clipStart = currentLesson?.start_time || 0;
              let rawEnd = (currentLesson?.end_time && currentLesson.end_time > 0) 
                ? currentLesson.end_time 
                : (playerRef.current?.duration > 0 ? playerRef.current.duration : (currentLesson?.duration || 0));
              const clipEnd = Math.max(clipStart + 1, rawEnd);
              const clipTotalSec = Math.max(1, clipEnd - clipStart);
              const elapsedSec = Math.min(clipTotalSec, Math.max(0, playerCurrentTime - clipStart));

              return (
                <div 
                  onMouseMove={handleMouseMovePlayer}
                  onMouseEnter={handleMouseMovePlayer}
                  style={{
                    position: 'absolute',
                    bottom: 0,
                    left: 0,
                    right: 0,
                    background: 'linear-gradient(to top, rgba(0,0,0,0.95), rgba(0,0,0,0.5) 70%, transparent)',
                    padding: '12px 16px 14px 16px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    zIndex: 90,
                    opacity: (showCustomControls || !isPlayingState) ? 1 : 0,
                    pointerEvents: (showCustomControls || !isPlayingState) ? 'auto' : 'none',
                    transition: 'opacity 0.3s ease, transform 0.3s ease',
                    transform: (showCustomControls || !isPlayingState) ? 'translateY(0)' : 'translateY(8px)'
                  }}
                >
                  {/* Custom Trimmed Scrubber Bar */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <input
                      type="range"
                      min={0}
                      max={clipTotalSec}
                      step={1}
                      value={elapsedSec}
                      onChange={(e) => {
                        const seekOffset = parseFloat(e.target.value);
                        const newTargetSec = clipStart + seekOffset;
                        setPlayerCurrentTime(newTargetSec);
                        if (playerRef.current) {
                          playerRef.current.currentTime = newTargetSec;
                        }
                      }}
                      style={{
                        flex: 1,
                        accentColor: 'var(--accent)',
                        cursor: 'pointer',
                        height: '5px',
                        borderRadius: '3px'
                      }}
                    />
                  </div>

                  {/* Controls Row: Play/Pause, Volume, Timer, Speed, Fullscreen */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#fff' }}>
                    {/* Left Controls: Play/Pause + Volume + Time */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                      {/* Play / Pause Button */}
                      <button
                        onClick={handleTogglePlayPause}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: 'var(--accent-text)',
                          cursor: 'pointer',
                          padding: 0,
                          display: 'flex',
                          alignItems: 'center'
                        }}
                        title={isPlayingState ? 'Pause (space)' : 'Play (space)'}
                      >
                        {isPlayingState ? <Pause size={20} /> : <Play size={20} />}
                      </button>

                      {/* Volume Controls: Mute/Unmute Icon + Interactive Volume Slider */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <button
                          onClick={() => {
                            if (playerRef.current) {
                              const nextMuted = !isMutedState;
                              setIsMutedState(nextMuted);
                              playerRef.current.muted = nextMuted;
                            }
                          }}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#fff',
                            cursor: 'pointer',
                            padding: 0,
                            display: 'flex',
                            alignItems: 'center',
                            opacity: 0.9
                          }}
                          title={isMutedState ? 'Unmute' : 'Mute'}
                        >
                          {isMutedState || playerVolume === 0 ? (
                            <VolumeX size={18} />
                          ) : playerVolume < 0.5 ? (
                            <Volume1 size={18} />
                          ) : (
                            <Volume2 size={18} />
                          )}
                        </button>

                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={isMutedState ? 0 : playerVolume}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            setPlayerVolume(val);
                            setIsMutedState(val === 0);
                            if (playerRef.current) {
                              playerRef.current.volume = val;
                              playerRef.current.muted = (val === 0);
                            }
                          }}
                          style={{
                            width: '55px',
                            accentColor: 'var(--accent)',
                            cursor: 'pointer',
                            height: '4px',
                            borderRadius: '2px'
                          }}
                          title="Volume"
                        />
                      </div>

                      {/* Time Counter */}
                      <span style={{ fontWeight: 600, fontSize: '0.8rem', color: '#e0e0e0', letterSpacing: '0.02em' }}>
                        {formatSecondsToTime(elapsedSec)} / {formatSecondsToTime(clipTotalSec)}
                      </span>
                    </div>

                    {/* Right Controls: Playback Speed + Fullscreen */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px', position: 'relative' }}>
                      {/* Speed Selector Button & Popover */}
                      <div style={{ position: 'relative' }}>
                        <button
                          onClick={() => setShowSpeedOptions(!showSpeedOptions)}
                          style={{
                            background: 'rgba(255,255,255,0.12)',
                            border: '1px solid rgba(255,255,255,0.2)',
                            borderRadius: '4px',
                            color: '#fff',
                            padding: '2px 8px',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px',
                            transition: 'all 0.2s ease'
                          }}
                          title="Playback Speed"
                        >
                          <Settings size={12} />
                          {playbackSpeed === 1 ? 'Normal' : `${playbackSpeed}x`}
                        </button>

                        {/* Speed Options Popover Menu */}
                        {showSpeedOptions && (
                          <div
                            style={{
                              position: 'absolute',
                              bottom: '32px',
                              right: 0,
                              background: 'rgba(35, 26, 46, 0.95)',
                              backdropFilter: 'blur(12px)',
                              border: '1px solid var(--accent)',
                              borderRadius: 'var(--border-radius-sm)',
                              padding: '6px 0',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '2px',
                              zIndex: 100,
                              boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
                              minWidth: '95px'
                            }}
                          >
                            {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((speed) => (
                              <button
                                key={speed}
                                onClick={() => {
                                  setPlaybackSpeed(speed);
                                  setShowSpeedOptions(false);
                                  if (playerRef.current) {
                                    playerRef.current.speed = speed;
                                  }
                                  if (userId && currentLesson?.id && typeof window !== 'undefined') {
                                    localStorage.setItem(`myide_speed_${userId}_${currentLesson.id}`, speed.toString());
                                  }
                                }}
                                style={{
                                  background: playbackSpeed === speed ? 'var(--accent)' : 'transparent',
                                  color: playbackSpeed === speed ? 'var(--primary-button-text)' : '#fff',
                                  border: 'none',
                                  padding: '5px 12px',
                                  fontSize: '0.75rem',
                                  fontWeight: playbackSpeed === speed ? 700 : 500,
                                  textAlign: 'left',
                                  cursor: 'pointer',
                                  transition: 'background 0.15s ease'
                                }}
                              >
                                {speed === 1 ? 'Normal (1x)' : `${speed}x`}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Fullscreen Toggle */}
                      <button
                        onClick={() => {
                          if (videoContainerRef.current?.parentElement) {
                            if (document.fullscreenElement) {
                              document.exitFullscreen();
                            } else {
                              videoContainerRef.current.parentElement.requestFullscreen();
                            }
                          }
                        }}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#fff',
                          cursor: 'pointer',
                          padding: 0,
                          opacity: 0.9,
                          display: 'flex',
                          alignItems: 'center'
                        }}
                        title="Toggle Fullscreen"
                      >
                        <Maximize2 size={18} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}
            
            {resumeNotice && (
              <div 
                style={{
                  position: 'absolute',
                  bottom: '24px',
                  left: '24px',
                  background: 'rgba(35, 26, 46, 0.85)',
                  backdropFilter: 'blur(12px)',
                  border: '1px solid var(--accent)',
                  color: 'var(--accent-text)',
                  padding: '10px 18px',
                  borderRadius: 'var(--border-radius-sm)',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  zIndex: 99,
                  boxShadow: '0 8px 24px rgba(0,0,0,0.3)',
                  animation: 'fadeInUp 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px'
                }}
              >
                <Clock size={14} />
                {resumeNotice}
              </div>
            )}
            <style>{`
              @keyframes fadeInUp {
                from { transform: translateY(12px); opacity: 0; }
                to { transform: translateY(0); opacity: 1; }
              }
            `}</style>
          </div>

          {/* Navigation & Actions Panel */}
          <div className="glass course-player-nav-panel" style={{ padding: '16px 20px', borderRadius: 'var(--border-radius-md)', display: 'flex', alignItems: 'center', gap: '12px' }}>
            {/* Prev / Next — full width, always on one line */}
            <div style={{ display: 'flex', gap: '8px', flex: 1 }}>
              <button
                onClick={() => navigateLesson('prev')}
                disabled={currentLessonIndex <= 0}
                style={{
                  flex: 1,
                  padding: '10px 14px',
                  borderRadius: 'var(--border-radius-sm)',
                  border: '1px solid var(--card-border)',
                  background: 'var(--card-bg)',
                  color: 'var(--foreground)',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '5px',
                  opacity: currentLessonIndex <= 0 ? 0.45 : 1,
                  cursor: currentLessonIndex <= 0 ? 'not-allowed' : 'pointer',
                  whiteSpace: 'nowrap'
                }}
              >
                <ArrowLeft size={15} />
                Prev
              </button>

              <button
                onClick={() => navigateLesson('next')}
                disabled={currentLessonIndex >= lessons.length - 1 || currentLessonIndex === -1}
                style={{
                  flex: 1,
                  padding: '10px 14px',
                  borderRadius: 'var(--border-radius-sm)',
                  border: '1px solid var(--card-border)',
                  background: 'var(--card-bg)',
                  color: 'var(--foreground)',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '5px',
                  opacity: currentLessonIndex >= lessons.length - 1 ? 0.45 : 1,
                  cursor: currentLessonIndex >= lessons.length - 1 ? 'not-allowed' : 'pointer',
                  whiteSpace: 'nowrap'
                }}
              >
                Next
                <ArrowRight size={15} />
              </button>
            </div>

            {currentLesson && (
              <button
                className="course-player-mark-btn"
                onClick={() => handleMarkComplete(currentLesson.id)}
                style={{
                  padding: '10px 18px',
                  borderRadius: 'var(--border-radius-sm)',
                  border: 'none',
                  background: completedLessons.has(currentLesson.id) ? 'rgba(212, 172, 144, 0.12)' : 'var(--accent)',
                  color: completedLessons.has(currentLesson.id) ? 'var(--foreground)' : 'var(--primary-button-text)',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                  transition: 'var(--transition-smooth)',
                  whiteSpace: 'nowrap',
                  flexShrink: 0
                }}
              >
                <CheckCircle size={15} />
                {completedLessons.has(currentLesson.id) ? 'Completed ✓' : 'Mark Complete'}
              </button>
            )}
          </div>

          {/* Lesson Details */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px' }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>About this Lesson</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
              {currentLesson?.description || "In this video segment, we discuss training metrics, focus-time logging, and RLS configurations. This course contains premium voiceover training curriculum designed to elevate employees' professional broadcast standards. While this video plays, focus-time logs actively record watch metrics down to the second, which automatically pauses if you exit the browser tab."}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
