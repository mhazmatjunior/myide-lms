import React, { useState, useEffect, useRef, useMemo } from 'react';
import { parseCourseLockMetadata, evaluateCourseLockStatus } from '../lib/courseLockUtils';
import { StyleSheet, Text, View, Pressable, ScrollView, ActivityIndicator, Dimensions, PanResponder, AppState } from 'react-native';
import { supabase } from '../lib/supabase';
import { themeColors, defaultRadius } from '../lib/theme';
import YoutubePlayer from 'react-native-youtube-iframe';
import { WebView } from 'react-native-webview';
import { ChevronLeft, X, BookOpen, ArrowLeft, ArrowRight, CheckCircle, Circle, Clock, Lock } from 'lucide-react-native';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const SIDEBAR_WIDTH = Math.min(300, SCREEN_WIDTH * 0.85);

export default function CoursePlayerScreen({ user, course, currentTheme, onBackToDashboard }) {
  const colors = themeColors[currentTheme];
  const [loading, setLoading] = useState(true);
  
  // Sidebar starts CLOSED on mobile
  const [sidebarOpen, setSidebarOpen] = useState(false);
  
  // Data states
  const [modules, setModules] = useState([]);
  const [lessons, setLessons] = useState([]);
  const [currentLesson, setCurrentLesson] = useState(null);
  const [completedLessons, setCompletedLessons] = useState(new Set());
  const [lessonsProgress, setLessonsProgress] = useState({});
  const [resumeNotice, setResumeNotice] = useState(null);
  const [lockInfo, setLockInfo] = useState({ isLocked: false, reason: '' });

  // Watch time tracking (Focus log simulation)
  const [isPlaying, setIsPlaying] = useState(false);
  const secondsCountRef = useRef(0);
  const timerRef = useRef(null);
  const playerRef = useRef(null);

  // Swipe gesture configuration
  // Swipe gesture configuration using useMemo to avoid accessing refs during render
  const panResponder = useMemo(() => {
    return PanResponder.create({
      onMoveShouldSetPanResponder: (evt, gestureState) => {
        // Detect horizontal swipe
        return Math.abs(gestureState.dx) > 30 && Math.abs(gestureState.dy) < 20;
      },
      onPanResponderRelease: (evt, gestureState) => {
        if (gestureState.dx > 50) {
          // Swipe Right -> Open Sidebar
          setSidebarOpen(true);
        } else if (gestureState.dx < -50) {
          // Swipe Left -> Close Sidebar
          setSidebarOpen(false);
        }
      }
    });
  }, []);

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const saveProgressLogs = async () => {
    if (!currentLesson || !user) return;
    const watched = secondsCountRef.current;
    secondsCountRef.current = 0; // reset local count immediately so no seconds are lost or double counted

    let lastPos = 0;
    if (playerRef.current && currentLesson.video_source === 'youtube') {
      try {
        lastPos = await Promise.race([
          playerRef.current.getCurrentTime(),
          new Promise(res => setTimeout(() => res(0), 1000))
        ]);
      } catch (e) {
        console.warn('Error fetching video current time:', e);
      }
    }

    if (watched === 0 && lastPos === 0) return;

    try {
      // 1. Fetch existing time_tracking_log to calculate accumulated total watched seconds for this lesson
      const { data: existingLog } = await supabase
        .from('time_tracking_logs')
        .select('*')
        .eq('user_id', user.id)
        .eq('lesson_id', currentLesson.id)
        .maybeSingle();

      const newTotalSeconds = (existingLog?.seconds_watched || 0) + watched;

      // Upsert into time_tracking_logs using last_tracked_at (NOT created_at!)
      if (watched > 0) {
        await supabase
          .from('time_tracking_logs')
          .upsert({
            user_id: user.id,
            lesson_id: currentLesson.id,
            seconds_watched: newTotalSeconds,
            last_tracked_at: new Date().toISOString()
          }, { onConflict: 'user_id,lesson_id' });
      }

      // 2. Fetch existing user_progress to update last_position
      const { data: existingProgress } = await supabase
        .from('user_progress')
        .select('*')
        .eq('user_id', user.id)
        .eq('lesson_id', currentLesson.id)
        .maybeSingle();

      const { data: updatedProgress } = await supabase
        .from('user_progress')
        .upsert({
          user_id: user.id,
          lesson_id: currentLesson.id,
          completed: existingProgress?.completed || false,
          last_position: lastPos > 0 ? Math.floor(lastPos) : (existingProgress?.last_position || 0),
          updated_at: new Date().toISOString()
        }, { onConflict: 'user_id,lesson_id' })
        .select('*')
        .maybeSingle();

      if (updatedProgress) {
        setLessonsProgress(prev => ({
          ...prev,
          [currentLesson.id]: updatedProgress
        }));
      }
    } catch (err) {
      console.warn('Error saving progress logs:', err);
    }
  };

  const startTimer = () => {
    stopTimer();
    timerRef.current = setInterval(() => {
      secondsCountRef.current += 1;
      // Save progress to database every 10 seconds of active watching
      if (secondsCountRef.current > 0 && secondsCountRef.current % 10 === 0) {
        saveProgressLogs();
      }
    }, 1000);
  };

  const setupAppStateListener = () => {
    const subscription = AppState.addEventListener('change', nextAppState => {
      if (nextAppState === 'background' || nextAppState === 'inactive') {
        // Stop timer when app goes background
        setIsPlaying(false);
        stopTimer();
        saveProgressLogs();
      }
    });
    return () => subscription.remove();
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

  const handlePlayerReady = () => {
    if (!currentLesson) return;
    const savedProgress = lessonsProgress[currentLesson.id];
    if (savedProgress && savedProgress.last_position > 0) {
      const targetTime = savedProgress.last_position;
      playerRef.current?.seekTo(targetTime, true);
      showResumeNotification(targetTime);
    }
  };

  const fetchCourseDetails = async () => {
    try {
      setLoading(true);

      const { data: userProf } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
      const userRole = userProf?.role || user.role;
      
      const { data: latestCourse } = await supabase.from('courses').select('*').eq('id', course.id).single();
      const lockEval = evaluateCourseLockStatus(latestCourse || course, user.id, userRole);
      setLockInfo(lockEval);

      if (lockEval.isLocked) {
        setLoading(false);
        return;
      }

      // Fetch modules
      const { data: modulesData } = await supabase
        .from('modules')
        .select('*')
        .eq('course_id', course.id);

      const sortedModules = modulesData ? modulesData.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)) : [];
      setModules(sortedModules);

      // Fetch lessons using module IDs
      let allLessons = [];
      if (sortedModules.length > 0) {
        const moduleIds = sortedModules.map(m => m.id);
        const { data: lessonsData } = await supabase
          .from('lessons')
          .select('*')
          .in('module_id', moduleIds);
        
        if (lessonsData) {
          allLessons = lessonsData.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
        }
      }
      setLessons(allLessons);

      // Fetch progress
      const { data: progressData } = await supabase
        .from('user_progress')
        .select('*')
        .eq('user_id', user.id);

      const compSet = new Set();
      const progressMap = {};
      if (progressData) {
        progressData.forEach(p => {
          if (p.completed) compSet.add(p.lesson_id);
          progressMap[p.lesson_id] = p;
        });
      }
      setCompletedLessons(compSet);
      setLessonsProgress(progressMap);

      if (allLessons.length > 0) {
        // Choose first uncompleted lesson or first lesson
        const selected = allLessons.find(l => !compSet.has(l.id)) || allLessons[0];
        setCurrentLesson(selected);
      }
    } catch (err) {
      console.error('Error fetching course player details:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchCourseDetails();
    }, 0);
    const cleanupAppListener = setupAppStateListener();
    return () => {
      clearTimeout(timer);
      cleanupAppListener();
      stopTimer();
      saveProgressLogs();
    };
  }, [course]);

  // Live Lock Eviction Polling Effect
  useEffect(() => {
    if (!user || !course || lockInfo.isLocked) return;

    const interval = setInterval(async () => {
      try {
        const { data: latestCourse } = await supabase.from('courses').select('*').eq('id', course.id).single();
        if (latestCourse) {
          const { data: userProf } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
          const evalStatus = evaluateCourseLockStatus(latestCourse, user.id, userProf?.role || user.role);
          if (evalStatus.isLocked) {
            setIsPlaying(false);
            stopTimer();
            saveProgressLogs();
            setLockInfo(evalStatus);
          }
        }
      } catch (err) {
        console.error('Error checking live mobile lock status:', err);
      }
    }, 10000);

    return () => clearInterval(interval);
  }, [user, course, lockInfo.isLocked]);

  useEffect(() => {
    if (isPlaying) {
      startTimer();
    } else {
      stopTimer();
      saveProgressLogs(); // save progress logs on pause
    }
  }, [isPlaying, currentLesson]);

  // Navigation handlers
  const currentLessonIndex = lessons.findIndex(l => l.id === currentLesson?.id);

  const navigateLesson = async (direction) => {
    await saveProgressLogs(); // Save current progress before switching
    let nextIndex = currentLessonIndex + (direction === 'next' ? 1 : -1);
    if (nextIndex >= 0 && nextIndex < lessons.length) {
      setCurrentLesson(lessons[nextIndex]);
    }
  };

  const markLessonAsComplete = async (lessonId) => {
    if (!user || !lessonId) return;
    if (completedLessons.has(lessonId)) return;

    const newCompleted = new Set(completedLessons);
    newCompleted.add(lessonId);
    setCompletedLessons(newCompleted);

    try {
      const { data: existingProgress } = await supabase
        .from('user_progress')
        .select('*')
        .eq('user_id', user.id)
        .eq('lesson_id', lessonId)
        .single();

      await supabase
        .from('user_progress')
        .upsert({
          user_id: user.id,
          lesson_id: lessonId,
          completed: true,
          watch_time: existingProgress?.watch_time || 0,
          updated_at: new Date()
        }, { onConflict: 'user_id,lesson_id' });
    } catch (err) {
      console.error('Error marking lesson complete:', err);
    }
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

  const handleMarkComplete = async (lessonId) => {
    const isCompleted = completedLessons.has(lessonId);
    const newCompleted = new Set(completedLessons);
    if (isCompleted) {
      newCompleted.delete(lessonId);
    } else {
      newCompleted.add(lessonId);
    }
    setCompletedLessons(newCompleted);

    try {
      const { data: existingProgress } = await supabase
        .from('user_progress')
        .select('*')
        .eq('user_id', user.id)
        .eq('lesson_id', lessonId)
        .single();

      await supabase
        .from('user_progress')
        .upsert({
          user_id: user.id,
          lesson_id: lessonId,
          completed: !isCompleted,
          watch_time: existingProgress?.watch_time || 0,
          updated_at: new Date()
        }, { onConflict: 'user_id,lesson_id' });
    } catch (err) {
      console.error('Error updating complete flag:', err);
    }
  };

  const getProgressPercentage = () => {
    if (!lessons || lessons.length === 0) return 0;
    const courseLessonIds = lessons.map(l => l.id);
    const completedCount = courseLessonIds.filter(id => completedLessons.has(id)).length;
    return Math.min(100, Math.round((completedCount / lessons.length) * 100));
  };

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.accent} size="large" />
      </View>
    );
  }

  if (lockInfo.isLocked) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, justifyContent: 'center', alignItems: 'center', padding: 24 }]}>
        <View style={{ backgroundColor: 'rgba(239, 68, 68, 0.12)', padding: 20, borderRadius: 99, marginBottom: 16, borderWidth: 1, borderColor: 'rgba(239, 68, 68, 0.3)' }}>
          <Lock size={48} color="#ef4444" />
        </View>
        <Text style={{ fontSize: 22, fontWeight: '800', color: colors.foreground, textAlign: 'center', marginBottom: 8 }}>
          Course Locked by Admin
        </Text>
        <Text style={{ fontSize: 13, color: colors.textMuted, textAlign: 'center', lineHeight: 18, marginBottom: 24, maxWidth: 300 }}>
          {lockInfo.reason || 'This course has been locked by the administrator and is no longer accessible.'}
        </Text>
        <Pressable
          style={{ backgroundColor: colors.accent, paddingHorizontal: 24, paddingVertical: 12, borderRadius: defaultRadius.sm, flexDirection: 'row', alignItems: 'center', gap: 8 }}
          onPress={onBackToDashboard}
        >
          <ArrowLeft size={16} color={colors.primaryButtonText} />
          <Text style={{ color: colors.primaryButtonText, fontWeight: '700', fontSize: 14 }}>Return to Dashboard</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Invisible Swipe Zone on the Left Edge to Open Menu */}
      {!sidebarOpen ? (
        <View 
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            bottom: 0,
            width: 40,
            zIndex: 98,
            backgroundColor: 'transparent'
          }}
          {...panResponder.panHandlers}
        />
      ) : null}

      {/* Drawer Overlay Backdrop */}
      {sidebarOpen ? (
        <View 
          style={styles.backdrop} 
          {...panResponder.panHandlers}
        >
          <Pressable style={{ flex: 1 }} onPress={() => setSidebarOpen(false)} />
        </View>
      ) : null}

      {/* Slide-out Sidebar Navigation Drawer */}
      {sidebarOpen ? (
        <View 
          style={[styles.sidebar, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}
          {...panResponder.panHandlers}
        >
          {/* Header Row */}
          <View style={[styles.sidebarHeader, { borderColor: colors.cardBorder }]}>
            <Pressable 
              style={styles.backBtn} 
              onPress={async () => {
                await saveProgressLogs();
                onBackToDashboard();
              }}
            >
              <ChevronLeft size={16} color={colors.textMuted} />
              <Text style={[styles.backBtnText, { color: colors.textMuted }]}>Dashboard</Text>
            </Pressable>

            {/* Close button uses the accent color */}
            <Pressable 
              style={[styles.closeBtn, { backgroundColor: colors.accentFaint, borderColor: colors.accent }]}
              onPress={() => setSidebarOpen(false)}
            >
              <X size={12} color={colors.accent} />
              <Text style={[styles.closeBtnText, { color: colors.accentText }]}>Close</Text>
            </Pressable>
          </View>

          <View style={styles.sidebarDetails}>
            <Text style={[styles.sidebarTitle, { color: colors.foreground }]}>{course.title}</Text>
            {/* Progress Bar */}
            <View style={styles.progressRow}>
              <View style={[styles.progressBarBg, { backgroundColor: colors.accentGlow }]}>
                <View style={[styles.progressBarFill, { width: `${getProgressPercentage()}%`, backgroundColor: colors.accent }]} />
              </View>
              <Text style={[styles.progressPct, { color: colors.accentText }]}>{getProgressPercentage()}%</Text>
            </View>
          </View>

          {/* Module Scroll List */}
          <ScrollView style={styles.moduleScroll}>
            {modules.map(mod => {
              const moduleLessons = lessons.filter(l => l.module_id === mod.id);
              if (moduleLessons.length === 0) return null;

              return (
                <View key={mod.id} style={styles.moduleItem}>
                  <Text style={[styles.moduleTitle, { color: colors.textMuted }]}>{mod.title}</Text>
                  <View style={styles.lessonsList}>
                    {moduleLessons.map(lesson => {
                      const isActive = currentLesson?.id === lesson.id;
                      const isCompleted = completedLessons.has(lesson.id);

                      return (
                        <Pressable
                          key={lesson.id}
                          style={[styles.lessonBtn, isActive && { backgroundColor: colors.accentGlow }]}
                          onPress={async () => {
                            await saveProgressLogs();
                            setCurrentLesson(lesson);
                            setSidebarOpen(false);
                          }}
                        >
                          <Pressable onPress={() => handleMarkComplete(lesson.id)} style={styles.checkIcon}>
                            {isCompleted ? (
                              <CheckCircle size={18} color={colors.accent} fill={colors.accentGlow} />
                            ) : (
                              <Circle size={18} color={colors.textMuted} />
                            )}
                          </Pressable>
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.lessonTitle, { color: colors.foreground, fontWeight: isActive ? '700' : '500' }]}>
                              {lesson.title}
                            </Text>
                            <Text style={{ fontSize: 10, color: colors.textMuted, marginTop: 2 }}>
                              {formatLessonDuration(lesson.duration)}
                            </Text>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {/* Main Player Screen Content */}
      <View style={styles.playerContainer}>
        {/* Course player page Header Toggle row */}
        <View style={[styles.playerHeader, { borderColor: colors.cardBorder }]}>
          <Pressable 
            style={[styles.menuToggleBtn, { backgroundColor: sidebarOpen ? colors.surfaceRaised : colors.accent }]}
            onPress={() => setSidebarOpen(!sidebarOpen)}
          >
            <BookOpen size={14} color={sidebarOpen ? colors.foreground : colors.primaryButtonText} />
            <Text style={[styles.menuToggleText, { color: sidebarOpen ? colors.foreground : colors.primaryButtonText }]}>
              {sidebarOpen ? 'Hide Menu' : 'Course Menu'}
            </Text>
          </Pressable>

          <View style={styles.playerHeaderInfo}>
            <Text style={[styles.lessonMeta, { color: colors.textMuted }]}>
              Lesson {currentLessonIndex + 1} of {lessons.length}
            </Text>
            <Text style={[styles.currentLessonTitle, { color: colors.foreground }]} numberOfLines={1}>
              {currentLesson?.title}
            </Text>
          </View>
        </View>

        {/* Video Frame */}
        {currentLesson ? (
          <View style={[styles.videoCard, { height: Dimensions.get('window').width * 0.5625, position: 'relative' }]}>
            {currentLesson.video_source === 'youtube' ? (
              <YoutubePlayer
                key={currentLesson.id}
                ref={playerRef}
                height={Dimensions.get('window').width * 0.5625}
                videoId={currentLesson.video_url}
                initialPlayerParams={{
                  controls: (currentLesson.start_time > 0 || currentLesson.end_time > 0) ? 0 : 1,
                  start: currentLesson.start_time || 0,
                  end: currentLesson.end_time || undefined
                }}
                onReady={handlePlayerReady}
                onChangeState={(state) => {
                  if (state === 'playing') {
                    setIsPlaying(true);
                  } else if (state === 'ended') {
                    setIsPlaying(false);
                    markLessonAsComplete(currentLesson.id);
                  } else {
                    setIsPlaying(false);
                  }
                }}
              />
            ) : (
              <WebView
                style={{ flex: 1, backgroundColor: '#000' }}
                allowsFullscreenVideo={true}
                allowsInlineMediaPlayback={true}
                mediaPlaybackRequiresUserAction={false}
                source={{
                  html: `
                    <html>
                      <body style="margin:0;padding:0;background:#000;display:flex;justify-content:center;align-items:center;height:100%;">
                        <video 
                          src="${currentLesson.video_url}" 
                          controls 
                          playsinline 
                          autoplay 
                          style="width:100%;height:100%;object-fit:contain;"
                        />
                      </body>
                    </html>
                  `
                }}
              />
            )}
            
            {/* Resume Notification Overlay Toast */}
            {resumeNotice && (
              <View 
                style={{
                  position: 'absolute',
                  bottom: 16,
                  left: 16,
                  backgroundColor: 'rgba(35, 26, 46, 0.9)',
                  borderColor: colors.accent,
                  borderWidth: 1,
                  paddingVertical: 8,
                  paddingHorizontal: 14,
                  borderRadius: defaultRadius.sm,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  zIndex: 99,
                  shadowColor: '#000',
                  shadowOffset: { width: 0, height: 4 },
                  shadowOpacity: 0.3,
                  shadowRadius: 6,
                  elevation: 5
                }}
              >
                <Clock size={12} color={colors.accent} />
                <Text style={{ color: colors.accentText, fontSize: 12, fontWeight: '700' }}>{resumeNotice}</Text>
              </View>
            )}
          </View>
        ) : null}

        {/* Bottom controls panel */}
        <View style={[styles.controlPanel, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}>
          {/* Prev/Next buttons on ONE single line with flex: 1 */}
          <View style={styles.navRow}>
            <Pressable 
              style={({ pressed }) => [
                styles.navBtn, 
                { backgroundColor: colors.surfaceRaised, borderColor: colors.cardBorder, opacity: currentLessonIndex <= 0 ? 0.45 : pressed ? 0.8 : 1 }
              ]}
              disabled={currentLessonIndex <= 0}
              onPress={() => navigateLesson('prev')}
            >
              <ArrowLeft size={14} color={colors.foreground} />
              <Text style={[styles.navBtnText, { color: colors.foreground }]}>Prev</Text>
            </Pressable>

            <Pressable 
              style={({ pressed }) => [
                styles.navBtn, 
                { backgroundColor: colors.surfaceRaised, borderColor: colors.cardBorder, opacity: currentLessonIndex >= lessons.length - 1 ? 0.45 : pressed ? 0.8 : 1 }
              ]}
              disabled={currentLessonIndex >= lessons.length - 1}
              onPress={() => navigateLesson('next')}
            >
              <Text style={[styles.navBtnText, { color: colors.foreground }]}>Next</Text>
              <ArrowRight size={14} color={colors.foreground} />
            </Pressable>
          </View>

          {/* Mark complete button */}
          {currentLesson ? (
            <Pressable
              style={({ pressed }) => [
                styles.markCompleteBtn,
                { 
                  backgroundColor: completedLessons.has(currentLesson.id) ? colors.accentGlow : colors.accent,
                  opacity: pressed ? 0.9 : 1
                }
              ]}
              onPress={() => handleMarkComplete(currentLesson.id)}
            >
              <CheckCircle size={15} color={completedLessons.has(currentLesson.id) ? colors.accent : colors.primaryButtonText} />
              <Text 
                style={[
                  styles.markCompleteBtnText, 
                  { color: completedLessons.has(currentLesson.id) ? colors.accentText : colors.primaryButtonText }
                ]}
              >
                {completedLessons.has(currentLesson.id) ? 'Completed ✓' : 'Mark Complete'}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {/* Details Scroll */}
        <ScrollView style={styles.detailScroll} contentContainerStyle={styles.detailContent}>
          <Text style={[styles.detailHeading, { color: colors.foreground }]}>About this Lesson</Text>
          <Text style={[styles.detailText, { color: colors.textMuted }]}>
            {currentLesson?.description || 'In this video segment, we discuss training metrics, focus-time logging, and config specifications.'}
          </Text>
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backdrop: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    zIndex: 99,
  },
  sidebar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: SIDEBAR_WIDTH,
    borderRightWidth: 1,
    zIndex: 100,
    elevation: 16,
  },
  sidebarHeader: {
    padding: 16,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  backBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  closeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: defaultRadius.sm,
    borderWidth: 1,
  },
  closeBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  sidebarDetails: {
    padding: 16,
    gap: 10,
  },
  sidebarTitle: {
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 18,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  progressBarBg: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 2,
  },
  progressPct: {
    fontSize: 11,
    fontWeight: '800',
  },
  moduleScroll: {
    flex: 1,
    paddingHorizontal: 12,
  },
  moduleItem: {
    marginBottom: 20,
  },
  moduleTitle: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
    paddingHorizontal: 8,
  },
  lessonsList: {
    gap: 4,
  },
  lessonBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: defaultRadius.sm,
  },
  checkIcon: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  lessonTitle: {
    fontSize: 12,
    flex: 1,
    lineHeight: 15,
  },
  playerContainer: {
    flex: 1,
  },
  playerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderBottomWidth: 1,
  },
  menuToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: defaultRadius.sm,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  menuToggleText: {
    fontSize: 11,
    fontWeight: '700',
  },
  playerHeaderInfo: {
    flex: 1,
  },
  lessonMeta: {
    fontSize: 9,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  currentLessonTitle: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 1,
  },
  videoCard: {
    width: '100%',
    backgroundColor: '#000',
  },
  controlPanel: {
    padding: 12,
    gap: 10,
    borderBottomWidth: 1,
  },
  navRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
  },
  navBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    padding: 10,
    borderRadius: defaultRadius.sm,
    borderWidth: 1,
  },
  navBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
  markCompleteBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: 10,
    borderRadius: defaultRadius.sm,
  },
  markCompleteBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  detailScroll: {
    flex: 1,
  },
  detailContent: {
    padding: 16,
    gap: 8,
  },
  detailHeading: {
    fontSize: 14,
    fontWeight: '800',
  },
  detailText: {
    fontSize: 12,
    lineHeight: 16,
  },
});
