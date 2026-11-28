import React, { useState, useEffect } from 'react';
import { parseCourseDepartments, getSortedCourses } from '../lib/courseUtils';
import { DEPARTMENTS_WITH_ALL } from '../lib/departments';
import { parseCourseLockMetadata, evaluateCourseLockStatus } from '../lib/courseLockUtils';
import { StyleSheet, Text, View, ScrollView, Pressable, ActivityIndicator, Image } from 'react-native';
import { supabase } from '../lib/supabase';
import { themeColors, defaultRadius } from '../lib/theme';
import { BookOpen, Award, Clock, ArrowRight, ShieldAlert, Lock, Unlock, Calendar, Filter } from 'lucide-react-native';

export default function DashboardScreen({ user, currentTheme, onSelectCourse, onNavigateToAdmin }) {
  const colors = themeColors[currentTheme];
  const [courses, setCourses] = useState([]);
  const [userProgress, setUserProgress] = useState([]);
  const [totalWatchSeconds, setTotalWatchSeconds] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selectedDeptFilter, setSelectedDeptFilter] = useState('All');

  const [completedCoursesCount, setCompletedCoursesCount] = useState(0);

  const fetchDashboardData = async (isBackground = false) => {
    if (!user) return;
    if (!isBackground) setLoading(true);
    try {
      // 1. Fetch courses
      const { data: coursesData, error: coursesError } = await supabase
        .from('courses')
        .select('*')
        .order('created_at', { ascending: true });

      if (coursesError) throw coursesError;

      // 2. Fetch user progress
      const { data: progressData, error: progressError } = await supabase
        .from('user_progress')
        .select('*')
        .eq('user_id', user.id);

      if (progressError) throw progressError;

      // 3. Fetch time tracking logs for total watch time
      const { data: timeLogsData, error: timeLogsError } = await supabase
        .from('time_tracking_logs')
        .select('*')
        .eq('user_id', user.id);

      if (timeLogsError) {
        console.warn('Error fetching time tracking logs:', timeLogsError);
      }

      // 4. Fetch modules and lessons to filter valid department lessons
      const { data: modulesData } = await supabase.from('modules').select('*');
      const { data: lessonsData } = await supabase.from('lessons').select('*');

      let visibleCourses = (coursesData || []).map(c => {
        const parsed = parseCourseDepartments(c);
        return {
          ...c,
          cleanDescription: parsed.cleanDescription,
          departments: parsed.departments
        };
      });

      // Fetch fresh profile departments for the logged-in user
      const { data: userProf } = await supabase
        .from('profiles')
        .select('departments, role')
        .eq('id', user.id)
        .maybeSingle();

      const userRole = userProf?.role || user.role;
      const userDepts = Array.isArray(userProf?.departments) && userProf.departments.length > 0
        ? userProf.departments
        : (Array.isArray(user?.departments) ? user.departments : []);

      if (userRole !== 'super_admin') {
        visibleCourses = visibleCourses.filter(course => {
          if (!course.departments || !Array.isArray(course.departments) || course.departments.length === 0) {
            return false;
          }
          if (userDepts.length === 0) return false;
          return course.departments.some(dept => userDepts.includes(dept));
        });
      }

      const coursesWithLockStatus = visibleCourses.map(c => {
        const lockStatus = evaluateCourseLockStatus(c, user.id, userRole);
        return {
          ...c,
          lockStatus
        };
      });

      // Filter valid lessons belonging to active unlocked courses only
      const activeCourseIds = coursesWithLockStatus.filter(c => !c.lockStatus.isLocked).map(c => c.id);
      const validModules = (modulesData || []).filter(m => activeCourseIds.includes(m.course_id));
      const validModuleIds = validModules.map(m => m.id);
      const validLessons = (lessonsData || []).filter(l => validModuleIds.includes(l.module_id));
      const validLessonIds = validLessons.map(l => l.id);

      const validProgress = (progressData || []).filter(p => validLessonIds.includes(p.lesson_id));

      let timeLogsSeconds = 0;
      if (timeLogsData) {
        timeLogsSeconds = timeLogsData
          .filter(l => validLessonIds.includes(l.lesson_id))
          .reduce((sum, log) => sum + (log.seconds_watched || 0), 0);
      }

      let userProgressSeconds = validProgress.reduce((sum, p) => sum + (p.watch_time || 0), 0);
      let totalSeconds = Math.max(timeLogsSeconds, userProgressSeconds);

      // Compute completed courses count dynamically
      const completedSet = new Set(validProgress.filter(p => p.completed).map(p => p.lesson_id));
      const completedCount = coursesWithLockStatus.filter(c => {
        const courseMods = (modulesData || []).filter(m => m.course_id === c.id);
        const courseModIds = courseMods.map(m => m.id);
        const courseLess = (lessonsData || []).filter(l => courseModIds.includes(l.module_id));
        if (courseLess.length === 0) return false;
        return courseLess.every(cl => completedSet.has(cl.id));
      }).length;

      setCourses(getSortedCourses(coursesWithLockStatus));
      setUserProgress(validProgress);
      setTotalWatchSeconds(totalSeconds);
      setCompletedCoursesCount(completedCount);
    } catch (err) {
      console.error('Error fetching dashboard data:', err);
    } finally {
      if (!isBackground) setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData(false);

    const intervalId = setInterval(() => {
      fetchDashboardData(true);
    }, 12000);

    return () => clearInterval(intervalId);
  }, [user]);

  const formatTime = (totalSecs) => {
    const hrs = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    if (hrs > 0) return `${hrs}h ${mins}m`;
    if (mins > 0) return `${mins}m ${secs}s`;
    return `${secs}s`;
  };

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={{ color: colors.textMuted, fontSize: 13, fontWeight: '600' }}>Loading Dashboard...</Text>
      </View>
    );
  }

  const totalCourses = courses.length;

  return (
    <ScrollView 
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={[styles.welcomeText, { color: colors.textMuted }]}>Welcome back 👋</Text>
          <Text style={[styles.userName, { color: colors.foreground }]}>{user?.full_name || 'Learner'}</Text>
        </View>

        {(user?.role === 'admin' || user?.role === 'super_admin') && (
          <Pressable 
            style={[styles.adminBtn, { backgroundColor: colors.accentFaint, borderColor: colors.accent }]}
            onPress={onNavigateToAdmin}
          >
            <ShieldAlert size={16} color={colors.accent} />
            <Text style={[styles.adminBtnText, { color: colors.accentText }]}>Admin</Text>
          </Pressable>
        )}
      </View>

      {/* Stats Row */}
      <View style={styles.statsRow}>
        {/* Stat Pill 1 */}
        <View style={[styles.statPill, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}>
          <View style={[styles.iconContainer, { backgroundColor: colors.accentGlow }]}>
            <BookOpen size={14} color={colors.accent} />
          </View>
          <View>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>Assigned</Text>
            <Text style={[styles.statValue, { color: colors.foreground }]}>{totalCourses}</Text>
          </View>
        </View>

        {/* Stat Pill 2 */}
        <View style={[styles.statPill, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}>
          <View style={[styles.iconContainer, { backgroundColor: colors.accentGlow }]}>
            <Award size={14} color={colors.accent} />
          </View>
          <View>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>Completed</Text>
            <Text style={[styles.statValue, { color: colors.foreground }]}>
              {completedCoursesCount} <Text style={{ fontSize: 10, color: colors.textMuted }}>/ {totalCourses}</Text>
            </Text>
          </View>
        </View>

        {/* Stat Pill 3 */}
        <View style={[styles.statPill, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}>
          <View style={[styles.iconContainer, { backgroundColor: colors.accentGlow }]}>
            <Clock size={14} color={colors.accent} />
          </View>
          <View>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>Watch Time</Text>
            <Text style={[styles.statValue, { color: colors.foreground }]}>{formatTime(totalWatchSeconds)}</Text>
          </View>
        </View>
      </View>

      {/* Curriculum Heading + Filter Chips */}
      <View style={{ marginBottom: 12 }}>
        <View style={styles.sectionHeadingRow}>
          <View style={[styles.headingIndicator, { backgroundColor: colors.accent }]} />
          <Text style={[styles.sectionHeading, { color: colors.foreground }]}>Your Training Curriculum</Text>
        </View>

        {/* Department Filter Chips for Superadmin & Multi-dept users */}
        {(user?.role === 'super_admin' || (user?.departments && user.departments.length > 1)) && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
            {DEPARTMENTS_WITH_ALL.map(dept => {
              const isSelected = selectedDeptFilter === dept;
              return (
                <Pressable
                  key={dept}
                  onPress={() => setSelectedDeptFilter(dept)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: isSelected ? colors.accentGlow : colors.surface,
                      borderColor: isSelected ? colors.accent : colors.cardBorder,
                      marginRight: 6
                    }
                  ]}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      { color: isSelected ? colors.accentText : colors.textMuted, fontWeight: isSelected ? '700' : '500' }
                    ]}
                  >
                    {dept === 'All' ? 'All Depts' : dept}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>

      {/* Courses List */}
      {courses.length === 0 ? (
        <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}>
          <Text style={{ color: colors.textMuted, fontSize: 14, textAlign: 'center' }}>
            No courses available yet. Contact an administrator.
          </Text>
        </View>
      ) : (
        <View style={styles.coursesGrid}>
          {courses
            .filter(course => {
              if (selectedDeptFilter === 'All') return true;
              return Array.isArray(course.departments) && course.departments.includes(selectedDeptFilter);
            })
            .map(course => {
            const lockStatus = course.lockStatus || evaluateCourseLockStatus(course, user?.id, user?.role);
            const isLocked = lockStatus.isLocked;

            return (
              <View 
                key={course.id} 
                style={[
                  styles.courseCard, 
                  { 
                    backgroundColor: colors.surface, 
                    borderColor: colors.cardBorder
                  }
                ]}
              >
                {/* Full-Card Cover Image Header */}
                <View style={[styles.thumbnailPlaceholder, { backgroundColor: colors.surfaceRaised }]}>
                  {course.thumbnail_url ? (
                    <Image source={{ uri: course.thumbnail_url }} style={styles.thumbnailImage} />
                  ) : (
                    <BookOpen size={36} color={colors.accent} />
                  )}

                  {/* Dark gradient overlay */}
                  <View style={styles.overlayGradient} />

                  {/* Status Overlay Badges */}
                  <View style={styles.badgeContainer}>
                    {isLocked ? (
                      <View style={styles.lockedBadge}>
                        <Lock size={11} color="#fff" />
                        <Text style={styles.lockedBadgeText}>Locked</Text>
                      </View>
                    ) : lockStatus.scheduledDate ? (
                      <View style={[styles.scheduledBadge, { borderColor: colors.clay }]}>
                        <Calendar size={11} color={colors.accent} />
                        <Text style={[styles.scheduledBadgeText, { color: colors.accentText }]}>
                          Locks {new Date(lockStatus.scheduledDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </Text>
                      </View>
                    ) : lockStatus.isUserUnlockedOverride ? (
                      <View style={styles.unlockedBadge}>
                        <Unlock size={11} color="#fff" />
                        <Text style={styles.unlockedBadgeText}>Special Extension</Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                <View style={styles.courseDetails}>
                  <Text style={[styles.courseTitle, { color: colors.foreground }]} numberOfLines={2}>
                    {course.title}
                  </Text>
                  <Text style={[styles.courseDesc, { color: colors.textMuted }]} numberOfLines={2}>
                    {course.cleanDescription || course.description || 'No description provided.'}
                  </Text>

                  {isLocked && lockStatus.reason ? (
                    <Text style={{ color: '#ef4444', fontSize: 11, fontStyle: 'italic', marginTop: 2 }}>
                      🔒 Note: {lockStatus.reason}
                    </Text>
                  ) : null}

                  {isLocked ? (
                    <View style={[styles.startBtn, { backgroundColor: 'rgba(239, 68, 68, 0.1)', borderColor: 'rgba(239, 68, 68, 0.25)', borderWidth: 1 }]}>
                      <Lock size={14} color="#ef4444" />
                      <Text style={[styles.startBtnText, { color: '#ef4444' }]}>Locked by Admin</Text>
                    </View>
                  ) : (
                    <Pressable 
                      style={({ pressed }) => [
                        styles.startBtn, 
                        { backgroundColor: colors.accentFaint, opacity: pressed ? 0.8 : 1 }
                      ]}
                      onPress={() => onSelectCourse(course)}
                    >
                      <Text style={[styles.startBtnText, { color: colors.accentText }]}>Start Training</Text>
                      <ArrowRight size={14} color={colors.accent} />
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: '600',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  headerLeft: {
    flex: 1,
  },
  welcomeText: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  userName: {
    fontSize: 20,
    fontWeight: '800',
    lineHeight: 24,
  },
  adminBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: 1,
  },
  adminBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  adminBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: defaultRadius.sm,
    borderWidth: 1,
    borderLeftWidth: 4,
    marginBottom: 16,
    gap: 8,
  },
  adminBannerLeft: {
    flex: 1,
  },
  adminBannerTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  adminBannerText: {
    fontSize: 11,
    marginTop: 1,
  },
  adminBannerButton: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: defaultRadius.sm,
  },
  statsStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 20,
  },
  statPill: {
    flex: 1,
    minWidth: 100,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 99,
    borderWidth: 1,
  },
  iconContainer: {
    padding: 6,
    borderRadius: 99,
  },
  statLabel: {
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  statValue: {
    fontSize: 14,
    fontWeight: '800',
  },
  sectionHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  headingIndicator: {
    width: 4,
    height: 18,
    borderRadius: 2,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: '800',
  },
  emptyCard: {
    padding: 32,
    borderRadius: defaultRadius.md,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  coursesGrid: {
    gap: 16,
  },
  courseCard: {
    borderRadius: defaultRadius.md,
    borderWidth: 1,
    overflow: 'hidden',
  },
  thumbnailPlaceholder: {
    height: 160,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  overlayGradient: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
  },
  badgeContainer: {
    position: 'absolute',
    top: 10,
    right: 10,
    gap: 4,
    alignItems: 'flex-end',
  },
  lockedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(239, 68, 68, 0.92)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  lockedBadgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '800',
  },
  scheduledBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(35, 26, 46, 0.92)',
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  scheduledBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  unlockedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(16, 185, 129, 0.92)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  unlockedBadgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '800',
  },
  courseDetails: {
    padding: 16,
    gap: 8,
  },
  courseTitle: {
    fontSize: 15,
    fontWeight: '800',
    lineHeight: 18,
  },
  courseDesc: {
    fontSize: 12,
    lineHeight: 16,
  },
  startBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: 10,
    borderRadius: defaultRadius.sm,
    marginTop: 4,
  },
  startBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
