import React, { useState, useEffect } from 'react';
import { parseCourseDepartments, encodeCourseDescription, getSortedCourses } from '../lib/courseUtils';
import { DEPARTMENTS_WITH_ALL } from '../lib/departments';
import { parseCourseLockMetadata, encodeCourseLockMetadata, evaluateCourseLockStatus } from '../lib/courseLockUtils';
import { StyleSheet, Text, View, ScrollView, Pressable, ActivityIndicator, Image, Modal, TextInput } from 'react-native';
import { supabase } from '../lib/supabase';
import { themeColors, defaultRadius } from '../lib/theme';
import { ShieldCheck, ChevronLeft, Users, BookOpen, Clock, Trash2, Key, Edit, AlertTriangle, Lock, Unlock, Calendar, Search, Filter, X } from 'lucide-react-native';

export default function AdminScreen({ user, currentTheme, onBackToDashboard }) {
  const colors = themeColors[currentTheme];
  const [loading, setLoading] = useState(true);
  
  // Data states
  const [profiles, setProfiles] = useState([]);
  const [courses, setCourses] = useState([]);
  const [userProgress, setUserProgress] = useState([]);
  const [timeLogs, setTimeLogs] = useState([]);
  const [allModules, setAllModules] = useState([]);
  const [allLessons, setAllLessons] = useState([]);
  const [allCoursesList, setAllCoursesList] = useState([]);
  const [activeAdminDepts, setActiveAdminDepts] = useState([]);
  const [activeAdminRole, setActiveAdminRole] = useState(user?.role || 'user');

  // Search & Super Admin Department Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDeptFilter, setSelectedDeptFilter] = useState('All');

  // Superadmin Action Modal States
  const [actionModal, setActionModal] = useState(null); // { type: 'role'|'password'|'delete', profile: {...} }
  const [inputVal, setInputVal] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState(null);

  const fetchAdminData = async (isBackground = false) => {
    try {
      if (!isBackground) setLoading(true);
      // 1. Fetch profiles
      const { data: profilesData } = await supabase
        .from('profiles')
        .select('*')
        .order('full_name', { ascending: true });

      // 2. Fetch courses
      const { data: coursesData } = await supabase
        .from('courses')
        .select('*');

      // 3. Fetch progress logs
      const { data: progressData } = await supabase
        .from('user_progress')
        .select('*');

      // 4. Fetch time logs
      const { data: timeLogsData } = await supabase
        .from('time_tracking_logs')
        .select('*');

      // 5. Fetch modules and lessons for department metric filtering
      const { data: modulesData } = await supabase.from('modules').select('*');
      const { data: lessonsData } = await supabase.from('lessons').select('*');

      let allCourses = (coursesData || []).map(c => {
        const parsed = parseCourseDepartments(c);
        return {
          ...c,
          cleanDescription: parsed.cleanDescription,
          departments: parsed.departments
        };
      });

      // Fetch fresh admin profile for the logged-in admin
      const { data: adminProf } = await supabase
        .from('profiles')
        .select('departments, role')
        .eq('id', user.id)
        .maybeSingle();

      const adminRole = adminProf?.role || user?.role;
      const adminDepts = Array.isArray(adminProf?.departments) && adminProf.departments.length > 0
        ? adminProf.departments
        : (Array.isArray(user?.departments) ? user.departments : []);

      let visibleCourses = allCourses;
      if (adminRole !== 'super_admin') {
        visibleCourses = allCourses.filter(course => {
          if (adminDepts.length === 0) return false;
          const courseDepts = Array.isArray(course.departments) ? course.departments : [];
          if (courseDepts.length === 0) return false;
          return courseDepts.some(dept => adminDepts.includes(dept));
        });
      }

      // Filter visible staff profiles according to admin's assigned department
      let visibleProfiles = (profilesData || []).filter(p => p.id !== user?.id);
      if (adminRole !== 'super_admin') {
        visibleProfiles = visibleProfiles.filter(p => {
          if (p.role !== 'user') return false; // Hide Super Admins and other Admins from regular content admins
          if (adminDepts.length === 0) return false;
          const userDepts = Array.isArray(p.departments) ? p.departments : [];
          if (userDepts.length === 0) return false;
          return userDepts.some(dept => adminDepts.includes(dept));
        });
      }

      setActiveAdminDepts(adminDepts);
      setActiveAdminRole(adminRole);
      setProfiles(visibleProfiles);
      setCourses(getSortedCourses(visibleCourses));
      setUserProgress(progressData || []);
      setTimeLogs(timeLogsData || []);
      setAllModules(modulesData || []);
      setAllLessons(lessonsData || []);
      setAllCoursesList(allCourses);
    } catch (err) {
      console.error('Error fetching admin data:', err);
    } finally {
      if (!isBackground) setLoading(false);
    }
  };

  useEffect(() => {
    fetchAdminData(false);

    const intervalId = setInterval(() => {
      fetchAdminData(true);
    }, 12000);

    return () => clearInterval(intervalId);
  }, []);

  // Superadmin action API calls
  const executeUserAction = async () => {
    if (!actionModal) return;
    const { type, profile } = actionModal;
    
    setActionLoading(true);
    setActionError(null);

    try {
      if (type === 'delete') {
        const { error } = await supabase.rpc('delete_user_by_admin', {
          target_user_id: profile.id
        });
        if (error) throw error;
        
        // Remove locally
        setProfiles(prev => prev.filter(p => p.id !== profile.id));
        setActionModal(null);
      } else if (type === 'password') {
        if (!inputVal || inputVal.trim().length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }
        
        const { error } = await supabase.rpc('update_user_password_by_admin', {
          target_user_id: profile.id,
          new_password: inputVal
        });
        if (error) throw error;
        
        setActionModal(null);
        setInputVal('');
      } else if (type === 'role') {
        const { error } = await supabase
          .from('profiles')
          .update({ role: inputVal })
          .eq('id', profile.id);
          
        if (error) throw error;
        
        // Update locally
        setProfiles(prev => prev.map(p => p.id === profile.id ? { ...p, role: inputVal } : p));
        setActionModal(null);
        setInputVal('');
      }
    } catch (err) {
      console.error(`Error executing action ${type}:`, err);
      setActionError(err.message || 'An error occurred.');
    } finally {
      setActionLoading(false);
    }
  };

  // Helper to find valid lesson IDs for the viewing Admin's assigned department
  const getValidLessonIdsForUser = (targetProfileId) => {
    const isViewerSuperAdmin = activeAdminRole === 'super_admin';
    const viewerDepts = activeAdminDepts;

    const allowedCourses = allCoursesList.filter(course => {
      const targetProf = profiles.find(p => p.id === targetProfileId);
      const lockStatus = evaluateCourseLockStatus(course, targetProfileId, targetProf?.role || 'user');
      if (lockStatus.isLocked) return false;

      const targetDepts = Array.isArray(targetProf?.departments) ? targetProf.departments : [];
      if (targetDepts.length === 0) return false;

      const courseDepts = Array.isArray(course.departments) ? course.departments : [];
      if (courseDepts.length === 0) return false;

      // Student MUST belong to at least one department assigned to the course
      const studentBelongsToCourse = courseDepts.some(dept => targetDepts.includes(dept));
      if (!studentBelongsToCourse) return false;

      if (isViewerSuperAdmin) return true;

      if (viewerDepts.length === 0) return false;
      return courseDepts.some(dept => viewerDepts.includes(dept));
    });

    const validCourseIds = allowedCourses.map(c => c.id);
    const validMods = allModules.filter(m => validCourseIds.includes(m.course_id));
    const validModIds = validMods.map(m => m.id);
    return allLessons.filter(l => validModIds.includes(l.module_id)).map(l => l.id);
  };

  const getCompletedLessonsForUser = (userId) => {
    const validLessonIds = getValidLessonIdsForUser(userId);
    return userProgress.filter(p => p.user_id === userId && p.completed && validLessonIds.includes(p.lesson_id)).length;
  };

  const getUserWatchTimeSeconds = (userId) => {
    const validLessonIds = getValidLessonIdsForUser(userId);
    const userLogs = timeLogs.filter(l => l.user_id === userId && validLessonIds.includes(l.lesson_id));
    return userLogs.reduce((sum, log) => sum + (log.seconds_watched || 0), 0);
  };

  const formatTime = (totalSecs) => {
    const hrs = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    
    if (hrs > 0) {
      return `${hrs}h ${mins}m`;
    } else if (mins > 0) {
      return `${mins}m ${secs}s`;
    } else {
      return `${secs}s`;
    }
  };

  const getUserWatchTime = (userId) => {
    const sec = getUserWatchTimeSeconds(userId);
    return formatTime(sec);
  };

  const getFilteredProfiles = () => {
    let filtered = profiles;

    // 1. Super Admin Department Filter
    if (activeAdminRole === 'super_admin' && selectedDeptFilter !== 'All') {
      filtered = filtered.filter(p => {
        const pDepts = Array.isArray(p.departments) ? p.departments : [];
        return pDepts.includes(selectedDeptFilter);
      });
    }

    // 2. Real-time Search Query
    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase().trim();
      filtered = filtered.filter(p => {
        const nameMatch = (p.full_name || '').toLowerCase().includes(q);
        const emailMatch = (p.email || '').toLowerCase().includes(q);
        return nameMatch || emailMatch;
      });
    }

    return filtered;
  };

  const visibleProfiles = getFilteredProfiles();

  // Calculations
  const totalEmployees = visibleProfiles.length;
  const totalCourses = courses.length;
  const totalWatchSeconds = visibleProfiles.reduce((sum, p) => sum + getUserWatchTimeSeconds(p.id), 0);

  const formatWatchTime = (sec) => {
    return formatTime(sec);
  };

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.accent} size="large" />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content}>
        {/* Header */}
        <View style={styles.header}>
          <Pressable style={styles.backBtn} onPress={onBackToDashboard}>
            <ChevronLeft size={16} color={colors.textMuted} />
            <Text style={[styles.backBtnText, { color: colors.textMuted }]}>Dashboard</Text>
          </Pressable>
          
          <View style={styles.titleRow}>
            <ShieldCheck size={20} color={colors.accent} />
            <Text style={[styles.title, { color: colors.foreground }]}>Administrative Console</Text>
          </View>
        </View>

        {/* Stats row */}
        <View style={styles.statsRow}>
          {/* Stat 1 */}
          <View style={[styles.statCard, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}>
            <Users size={18} color={colors.accent} />
            <Text style={[styles.statNum, { color: colors.foreground }]}>{totalEmployees}</Text>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>Active Accounts</Text>
          </View>

          {/* Stat 2 */}
          <View style={[styles.statCard, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}>
            <BookOpen size={18} color={colors.accent} />
            <Text style={[styles.statNum, { color: colors.foreground }]}>{totalCourses}</Text>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>Courses</Text>
          </View>

          {/* Stat 3 */}
          <View style={[styles.statCard, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}>
            <Clock size={18} color={colors.accent} />
            <Text style={[styles.statNum, { color: colors.foreground }]}>{formatWatchTime(totalWatchSeconds)}</Text>
            <Text style={[styles.statLabel, { color: colors.textMuted }]}>Watch Time</Text>
          </View>
        </View>

        {/* Staff Progress List */}
        <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Staff Training Analytics</Text>

        {/* Search Bar */}
        <View style={[styles.searchBox, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}>
          <Search size={16} color={colors.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: colors.foreground }]}
            placeholder="Search staff by name or email..."
            placeholderTextColor={colors.textFaint}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCapitalize="none"
          />
          {searchQuery ? (
            <Pressable onPress={() => setSearchQuery('')}>
              <X size={16} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>

        {/* Department Filter (Only for Super Admin) */}
        {activeAdminRole === 'super_admin' && (
          <ScrollView 
            horizontal 
            showsHorizontalScrollIndicator={false} 
            contentContainerStyle={styles.filterRow}
          >
            {DEPARTMENTS_WITH_ALL.map(dept => {
              const isSelected = selectedDeptFilter === dept;
              return (
                <Pressable
                  key={dept}
                  style={[
                    styles.filterChip,
                    { 
                      backgroundColor: isSelected ? colors.accentFaint : colors.surface,
                      borderColor: isSelected ? colors.accent : colors.cardBorder 
                    }
                  ]}
                  onPress={() => setSelectedDeptFilter(dept)}
                >
                  <Text style={[styles.filterChipText, { color: isSelected ? colors.accentText : colors.textMuted, fontWeight: isSelected ? '700' : '500' }]}>
                    {dept === 'All' ? 'All Depts' : dept}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
        
        <View style={styles.staffGrid}>
          {visibleProfiles.length === 0 ? (
            <View style={{ padding: 24, alignItems: 'center', width: '100%' }}>
              <Text style={{ color: colors.textMuted, fontSize: 13, fontWeight: '600' }}>No matching employees found.</Text>
            </View>
          ) : (
            visibleProfiles.map(profile => {
              const finishedCount = getCompletedLessonsForUser(profile.id);
              const timeText = getUserWatchTime(profile.id);

              return (
                <View 
                  key={profile.id} 
                  style={[styles.staffCard, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}
                >
                  <View style={styles.staffHeader}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={[styles.staffName, { color: colors.foreground }]}>{profile.full_name}</Text>
                      <Text style={[styles.staffEmail, { color: colors.textMuted }]} numberOfLines={1}>{profile.email}</Text>
                    </View>
                    <View style={[styles.roleBadge, { backgroundColor: colors.accentFaint }]}>
                      <Text style={[styles.roleBadgeText, { color: colors.accentText }]}>{profile.role}</Text>
                    </View>
                  </View>

                  <View style={[styles.divider, { backgroundColor: colors.cardBorder }]} />

                  <View style={styles.staffStats}>
                    <View style={styles.staffStatSub}>
                      <Text style={[styles.staffStatLabel, { color: colors.textMuted }]}>Lessons Taken</Text>
                      <Text style={[styles.staffStatVal, { color: colors.foreground }]}>{finishedCount} Completed</Text>
                    </View>
                    <View style={styles.staffStatSub}>
                      <Text style={[styles.staffStatLabel, { color: colors.textMuted }]}>Time Logged</Text>
                      <Text style={[styles.staffStatVal, { color: colors.foreground }]}>{timeText}</Text>
                    </View>
                  </View>

                  {/* Superadmin controls */}
                  {user?.role === 'super_admin' && profile.id !== user.id ? (
                    <>
                      <View style={[styles.divider, { backgroundColor: colors.cardBorder }]} />
                      <View style={styles.actionRow}>
                        <Pressable
                          style={({ pressed }) => [
                            styles.actionBtn,
                            { borderColor: colors.accent, opacity: pressed ? 0.7 : 1 }
                          ]}
                          onPress={() => {
                            setInputVal(profile.role);
                            setActionModal({ type: 'role', profile });
                            setActionError(null);
                          }}
                        >
                          <Edit size={11} color={colors.accent} />
                          <Text style={[styles.actionBtnText, { color: colors.accentText }]}>Role</Text>
                        </Pressable>

                        <Pressable
                          style={({ pressed }) => [
                            styles.actionBtn,
                            { borderColor: colors.accent, opacity: pressed ? 0.7 : 1 }
                          ]}
                          onPress={() => {
                            setInputVal('');
                            setActionModal({ type: 'password', profile });
                            setActionError(null);
                          }}
                        >
                          <Key size={11} color={colors.accent} />
                          <Text style={[styles.actionBtnText, { color: colors.accentText }]}>Password</Text>
                        </Pressable>

                        <Pressable
                          style={({ pressed }) => [
                            styles.actionBtn,
                            { borderColor: '#ef4444', opacity: pressed ? 0.7 : 1 }
                          ]}
                          onPress={() => {
                            setActionModal({ type: 'delete', profile });
                            setActionError(null);
                          }}
                        >
                          <Trash2 size={11} color="#ef4444" />
                          <Text style={[styles.actionBtnText, { color: '#ef4444' }]}>Delete</Text>
                        </Pressable>
                      </View>
                    </>
                  ) : null}
                </View>
              );
            })
          )}
        </View>
      </ScrollView>

      {/* Confirmation Modals for Superadmin actions */}
      {actionModal && (
        <Modal
          transparent={true}
          animationType="fade"
          visible={!!actionModal}
          onRequestClose={() => {
            if (!actionLoading) setActionModal(null);
          }}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}>
              <View style={styles.modalHeader}>
                <AlertTriangle size={20} color={actionModal.type === 'delete' ? '#ef4444' : colors.accent} />
                <Text style={[styles.modalTitle, { color: colors.foreground }]}>
                  {actionModal.type === 'delete' && 'Confirm User Deletion'}
                  {actionModal.type === 'password' && 'Reset User Password'}
                  {actionModal.type === 'role' && 'Modify User Role'}
                </Text>
              </View>

              {actionError && (
                <Text style={styles.errorText}>{actionError}</Text>
              )}

              {/* Delete layout */}
              {actionModal.type === 'delete' && (
                <Text style={[styles.modalMessage, { color: colors.textMuted }]}>
                  Are you sure you want to permanently delete <Text style={{ fontWeight: '700', color: colors.foreground }}>{actionModal.profile.full_name}</Text>? This action will delete their authentication credentials and all progress data. It cannot be undone.
                </Text>
              )}

              {/* Password layout */}
              {actionModal.type === 'password' && (
                <View style={styles.inputContainer}>
                  <Text style={[styles.modalMessage, { color: colors.textMuted, marginBottom: 8 }]}>
                    Enter the new password for <Text style={{ fontWeight: '700', color: colors.foreground }}>{actionModal.profile.full_name}</Text>:
                  </Text>
                  <TextInput
                    style={[styles.modalInput, { backgroundColor: colors.surfaceRaised, borderColor: colors.cardBorder, color: colors.foreground }]}
                    placeholder="Minimum 6 characters"
                    placeholderTextColor={colors.textFaint}
                    secureTextEntry={true}
                    value={inputVal}
                    onChangeText={setInputVal}
                    editable={!actionLoading}
                    autoFocus={true}
                  />
                </View>
              )}

              {/* Role layout */}
              {actionModal.type === 'role' && (
                <View style={styles.rolePickerContainer}>
                  <Text style={[styles.modalMessage, { color: colors.textMuted, marginBottom: 8 }]}>
                    Select new role for <Text style={{ fontWeight: '700', color: colors.foreground }}>{actionModal.profile.full_name}</Text>:
                  </Text>
                  <View style={styles.pickerRow}>
                    {['user', 'admin', 'super_admin'].map((roleOpt) => {
                      const isSelected = inputVal === roleOpt;
                      return (
                        <Pressable
                          key={roleOpt}
                          style={[
                            styles.pickerBtn,
                            { 
                              borderColor: colors.cardBorder, 
                              backgroundColor: isSelected ? colors.accentGlow : colors.surfaceRaised 
                            },
                            isSelected && { borderColor: colors.accent }
                          ]}
                          onPress={() => setInputVal(roleOpt)}
                          disabled={actionLoading}
                        >
                          <Text style={[styles.pickerBtnText, { color: isSelected ? colors.accentText : colors.textMuted, fontWeight: isSelected ? '800' : '500' }]}>
                            {roleOpt === 'super_admin' ? 'Super Admin' : roleOpt === 'admin' ? 'Admin' : 'User'}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* Actions row */}
              <View style={styles.modalActions}>
                <Pressable
                  style={[styles.modalBtn, styles.cancelBtn, { borderColor: colors.cardBorder }]}
                  onPress={() => {
                    if (!actionLoading) {
                      setActionModal(null);
                      setActionError(null);
                      setInputVal('');
                    }
                  }}
                  disabled={actionLoading}
                >
                  <Text style={[styles.cancelBtnText, { color: colors.textMuted }]}>Cancel</Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.modalBtn, 
                    actionModal.type === 'delete' ? styles.deleteBtn : { backgroundColor: colors.clay },
                    actionLoading && { opacity: 0.6 }
                  ]}
                  onPress={executeUserAction}
                  disabled={actionLoading}
                >
                  {actionLoading ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <Text style={[
                      styles.confirmBtnText,
                      actionModal.type === 'delete' && { color: '#ffffff' }
                    ]}>
                      {actionModal.type === 'delete' ? 'Delete' : 'Update'}
                    </Text>
                  )}
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </View>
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
  },
  header: {
    marginBottom: 20,
    gap: 8,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
  },
  backBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 24,
  },
  statCard: {
    flex: 1,
    padding: 12,
    borderRadius: defaultRadius.md,
    borderWidth: 1,
    alignItems: 'center',
    gap: 4,
  },
  statNum: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 2,
  },
  statLabel: {
    fontSize: 9,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 12,
  },
  staffGrid: {
    gap: 12,
  },
  staffCard: {
    padding: 16,
    borderRadius: defaultRadius.md,
    borderWidth: 1,
  },
  staffHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  staffName: {
    fontSize: 13,
    fontWeight: '800',
  },
  staffEmail: {
    fontSize: 11,
    marginTop: 1,
  },
  roleBadge: {
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  roleBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  divider: {
    height: 1,
    marginVertical: 12,
  },
  staffStats: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  staffStatSub: {
    gap: 2,
  },
  staffStatLabel: {
    fontSize: 9,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  staffStatVal: {
    fontSize: 12,
    fontWeight: '800',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
    borderRadius: defaultRadius.sm,
    borderWidth: 1,
    backgroundColor: 'transparent',
  },
  actionBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 340,
    borderRadius: defaultRadius.md,
    borderWidth: 1,
    padding: 20,
    gap: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  modalMessage: {
    fontSize: 12,
    lineHeight: 18,
  },
  inputContainer: {
    width: '100%',
  },
  modalInput: {
    width: '100%',
    height: 40,
    borderRadius: defaultRadius.sm,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 13,
  },
  rolePickerContainer: {
    width: '100%',
  },
  pickerRow: {
    flexDirection: 'row',
    gap: 6,
    width: '100%',
  },
  pickerBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: defaultRadius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerBtnText: {
    fontSize: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  modalBtn: {
    flex: 1,
    height: 38,
    borderRadius: defaultRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtn: {
    borderWidth: 1,
    backgroundColor: 'transparent',
  },
  deleteBtn: {
    backgroundColor: '#ef4444',
  },
  cancelBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  confirmBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#231A2E',
  },
  errorText: {
    color: '#ef4444',
    fontSize: 11,
    fontWeight: '600',
    backgroundColor: 'rgba(239, 68, 68, 0.08)',
    padding: 8,
    borderRadius: defaultRadius.sm,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.2)',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    height: 42,
    borderRadius: defaultRadius.sm,
    borderWidth: 1,
    gap: 8,
    marginTop: 4,
    marginBottom: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 0,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingBottom: 12,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 11,
  },
});
