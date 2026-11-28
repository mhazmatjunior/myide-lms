'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { parseCourseDepartments, encodeCourseDescription, getSortedCourses } from '@/lib/courseUtils';
import { DEPARTMENTS, DEPARTMENTS_WITH_ALL } from '@/lib/departments';
import { parseCourseLockMetadata, encodeCourseLockMetadata, evaluateCourseLockStatus } from '@/lib/courseLockUtils';
import { Users, BookOpen, Clock, Plus, BarChart3, Film, ListPlus, ShieldCheck, Pencil, Trash2, X, Check, ArrowLeft, AlertTriangle, Lock, Unlock, Calendar, Search, Filter } from 'lucide-react';

const renderThumbnail = (url, size = 40) => {
  const isUrl = url && (url.startsWith('http') || url.startsWith('/') || url.startsWith('data:'));
  if (isUrl) {
    return (
      <img 
        src={url} 
        alt="Thumbnail" 
        style={{ 
          width: `${size}px`, 
          height: `${size}px`, 
          objectFit: 'cover', 
          borderRadius: 'var(--border-radius-sm)',
          border: '1px solid var(--card-border)'
        }} 
      />
    );
  }
  return (
    <span style={{ fontSize: `${size * 0.6}px`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: `${size}px`, height: `${size}px` }}>
      {url || '🎙️'}
    </span>
  );
};

function AdminPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const courseIdParam = searchParams ? searchParams.get('courseId') : null;
  
  // States
  const [currentUser, setCurrentUser] = useState(null);
  const [activeTab, setActiveTab] = useState('analytics'); // analytics | courses
  const [loading, setLoading] = useState(true);
  
  // Analytics States
  const [profiles, setProfiles] = useState([]);
  const [progressList, setProgressList] = useState([]);
  const [timeLogs, setTimeLogs] = useState([]);
  const [courses, setCourses] = useState([]);
  const [lessons, setLessons] = useState([]);
  const [modules, setModules] = useState([]);
  
  // Member Creation States (Super Admin Only)
  const [showAddMemberForm, setShowAddMemberForm] = useState(false);
  const [memberEmail, setMemberEmail] = useState('');
  const [memberPassword, setMemberPassword] = useState('Welcome123!');
  const [memberFullName, setMemberFullName] = useState('');
  const [memberRole, setMemberRole] = useState('user');
  const [memberLoading, setMemberLoading] = useState(false);
  const [memberError, setMemberError] = useState(null);
  const [memberSuccess, setMemberSuccess] = useState(false);
  const [memberDepts, setMemberDepts] = useState([]);

  // Search & Super Admin Department Filter States for Employee Training Records
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDeptFilter, setSelectedDeptFilter] = useState('All');

  // Course Form States
  const [newCourseTitle, setNewCourseTitle] = useState('');
  const [newCourseDesc, setNewCourseDesc] = useState('');
  const [newCourseThumb, setNewCourseThumb] = useState('https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=200');
  const [newCourseDepts, setNewCourseDepts] = useState([]);
  const [formSuccess, setFormSuccess] = useState(false);
  const [pendingCoursePayload, setPendingCoursePayload] = useState(null);
  const [showNoDeptConfirmModal, setShowNoDeptConfirmModal] = useState(false);

  // Superadmin Action Modal States (Reset Password, Delete User, Change Role)
  const [actionModal, setActionModal] = useState(null); // { type: 'role'|'password'|'delete', profile: {...}, newRole?: string }
  const [inputVal, setInputVal] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState(null);

  // Selected Course Content Editor States
  const [selectedCourse, setSelectedCourse] = useState(null);
  const [selectedCourseModules, setSelectedCourseModules] = useState([]);
  const [selectedCourseLessons, setSelectedCourseLessons] = useState([]);
  const [loadingCourseContent, setLoadingCourseContent] = useState(false);
  const [newModuleTitle, setNewModuleTitle] = useState('');
  const [newLessonTitle, setNewLessonTitle] = useState('');
  const [newLessonDesc, setNewLessonDesc] = useState('');
  const [newLessonUrl, setNewLessonUrl] = useState('');
  const [newLessonStartTime, setNewLessonStartTime] = useState('');
  const [newLessonEndTime, setNewLessonEndTime] = useState('');
  const [newLessonDuration, setNewLessonDuration] = useState('10');
  const [isClipMode, setIsClipMode] = useState(false);
  const [activeModuleIdForNewLesson, setActiveModuleIdForNewLesson] = useState(null);
  const [detectedVideoDurationSec, setDetectedVideoDurationSec] = useState(0);
  const [lessonFormError, setLessonFormError] = useState(null);

  // CRUD States
  const [editingModuleId, setEditingModuleId] = useState(null);
  const [editingModuleTitle, setEditingModuleTitle] = useState('');
  const [activeDeleteTarget, setActiveDeleteTarget] = useState(null);
  const [editingLesson, setEditingLesson] = useState(null); 
  const [isEditingCourseInfo, setIsEditingCourseInfo] = useState(false);
  const [newCourseSortOrder, setNewCourseSortOrder] = useState('1');
  const [editCourseTitle, setEditCourseTitle] = useState('');
  const [editCourseDesc, setEditCourseDesc] = useState('');
  const [editCourseThumb, setEditCourseThumb] = useState('');
  const [editCourseDepts, setEditCourseDepts] = useState([]);
  const [editCourseSortOrder, setEditCourseSortOrder] = useState('1');
  const [editCourseIsLocked, setEditCourseIsLocked] = useState(false);
  const [editCourseLockReason, setEditCourseLockReason] = useState('');
  const [editCourseLockScheduledAt, setEditCourseLockScheduledAt] = useState('');
  const [editCourseUserOverrides, setEditCourseUserOverrides] = useState({});
  const [adminCourseDeptFilter, setAdminCourseDeptFilter] = useState('All');

  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const handleBackToDirectory = () => {
    setSelectedCourse(null);
    router.push('/admin');
  };

  const adminDepts = Array.isArray(currentUser?.departments) ? currentUser.departments : [];
  const isSuperAdmin = currentUser?.role === 'super_admin';
  const availableDepts = isSuperAdmin 
    ? DEPARTMENTS 
    : adminDepts;

  const visibleCourses = courses.filter(course => {
    if (isSuperAdmin) return true;
    if (adminDepts.length === 0) return false;
    const courseDepts = Array.isArray(course.departments) ? course.departments : [];
    if (courseDepts.length === 0) return false;
    return courseDepts.some(dept => adminDepts.includes(dept));
  });

  useEffect(() => {
    if (courseIdParam && courses.length > 0) {
      const target = courses.find(c => c.id === courseIdParam);
      if (target && (!selectedCourse || selectedCourse.id !== target.id)) {
        handleSelectCourse(target, false);
      }
    } else if (!courseIdParam && selectedCourse) {
      setSelectedCourse(null);
    }
  }, [courseIdParam, courses]);

  // Authenticate user and fetch admin panel data with 12s background polling
  useEffect(() => {
    let intervalId = null;

    const fetchAdminData = async (isBackground = false) => {
      if (!isBackground) setLoading(true);
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.user) {
          router.push('/');
          return;
        }
        
        // Fetch user profile to verify admin role
        let { data: profile } = await supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
        
        const metaRole = session.user.user_metadata?.role || 'user';
        const metaName = session.user.user_metadata?.full_name || session.user.email.split('@')[0];
        const defaultDepts = metaRole === 'super_admin' ? DEPARTMENTS : (session.user.user_metadata?.departments || []);

        if (!profile) {
          profile = {
            id: session.user.id,
            email: session.user.email,
            full_name: metaName,
            role: metaRole,
            departments: defaultDepts
          };
        }

        const activeRole = profile?.role || metaRole;

        if (activeRole !== 'admin' && activeRole !== 'super_admin') {
          router.push('/dashboard');
          return;
        }
        
        setCurrentUser({ ...profile, role: activeRole });

        // Fetch all profiles, courses, progress logs and watch time logs
        const { data: profilesData } = await supabase.from('profiles').select('*');
        const { data: coursesData } = await supabase.from('courses').select('*');
        const { data: lessonsData } = await supabase.from('lessons').select('*');
        const { data: modulesData } = await supabase.from('modules').select('*');
        const { data: progressData } = await supabase.from('user_progress').select('*');
        const { data: timeLogsData } = await supabase.from('time_tracking_logs').select('*');

        const enrichedCourses = (coursesData || []).map(c => {
          const parsed = parseCourseDepartments(c);
          const lockMeta = parseCourseLockMetadata(c);
          return {
            ...c,
            cleanDescription: parsed.cleanDescription,
            departments: parsed.departments,
            lockMeta
          };
        });

        setProfiles(profilesData && profilesData.length > 0 ? profilesData : [profile]);
        setCourses(getSortedCourses(enrichedCourses));
        setLessons(lessonsData || []);
        setModules(modulesData || []);
        setProgressList(progressData || []);
        setTimeLogs(timeLogsData || []);
      } catch (err) {
        console.error('Error fetching admin data:', err);
      } finally {
        if (!isBackground) setLoading(false);
      }
    };

    fetchAdminData(false);

    intervalId = setInterval(() => {
      fetchAdminData(true);
    }, 12000);

    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [router, refreshTrigger]);

  const executeCourseSave = async (payload, deptsToAssign) => {
    try {
      const { data, error } = await supabase.from('courses').insert(payload).select().single();

      if (!error && data) {
        const parsed = parseCourseDepartments(data);
        const createdObj = { ...data, description: parsed.cleanDescription, departments: deptsToAssign };
        setCourses(prev => [...prev, createdObj]);
        setNewCourseTitle('');
        setNewCourseDesc('');
        setNewCourseThumb('https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=200');
        setNewCourseDepts([]);
        setFormSuccess(true);
        setTimeout(() => setFormSuccess(false), 3000);
      } else {
        console.error('Error creating course:', error);
      }
    } catch (err) {
      console.error('Error creating course:', err);
    }
  };

  const handleCreateCourse = (e) => {
    e.preventDefault();
    if (!newCourseTitle) return;

    if (!isSuperAdmin && adminDepts.length === 0) {
      alert("Permission Denied: Your admin account is not assigned to any department. Please ask a Super Admin to assign your department.");
      return;
    }

    const deptsToAssign = newCourseDepts.length > 0 
      ? newCourseDepts 
      : (isSuperAdmin ? [] : adminDepts);

    const sortRankNum = parseInt(newCourseSortOrder || '1', 10);
    const encodedDesc = encodeCourseDescription(newCourseDesc, deptsToAssign, sortRankNum);
    const payload = {
      title: newCourseTitle,
      description: encodedDesc,
      thumbnail_url: newCourseThumb
    };

    if (deptsToAssign.length === 0 && isSuperAdmin) {
      setPendingCoursePayload(payload);
      setShowNoDeptConfirmModal(true);
    } else {
      executeCourseSave(payload, deptsToAssign);
    }
  };

  const handleUpdateRole = async (userId, newRole) => {
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ role: newRole })
        .eq('id', userId);
        
      if (!error) {
        setProfiles(prev => prev.map(p => p.id === userId ? { ...p, role: newRole } : p));
      } else {
        console.error('Error updating user role:', error);
      }
    } catch (err) {
      console.error('Error updating user role:', err);
    }
  };

  const handleToggleDepartment = async (userId, currentDepts, deptName, checked) => {
    let newDepts = Array.isArray(currentDepts) ? [...currentDepts] : [];
    if (checked) {
      if (!newDepts.includes(deptName)) {
        newDepts.push(deptName);
      }
    } else {
      newDepts = newDepts.filter(d => d !== deptName);
    }

    try {
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      
      const targetUser = profiles.find(p => p.id === userId);
      if (targetUser?.role === 'super_admin') {
        // Super Admins belong to ALL departments by default and cannot be altered
        return;
      }

      if (!supabaseUrl || !supabaseAnonKey) {
        // Mock DB update
        const mockProfiles = localStorage.getItem('mock_profiles') || '[]';
        const list = JSON.parse(mockProfiles);
        const idx = list.findIndex(p => p.id === userId);
        if (idx > -1) {
          list[idx] = { ...list[idx], departments: newDepts };
          localStorage.setItem('mock_profiles', JSON.stringify(list));
          setProfiles(list);
        }
        return;
      }

      // Live DB update
      const { error } = await supabase
        .from('profiles')
        .update({ departments: newDepts })
        .eq('id', userId);
        
      if (!error) {
        setProfiles(prev => prev.map(p => p.id === userId ? { ...p, departments: newDepts } : p));
      } else {
        console.error('Error updating departments:', error);
      }
    } catch (err) {
      console.error('Error updating departments:', err);
    }
  };

  const handleCreateMember = async (e) => {
    e.preventDefault();
    if (!memberEmail || !memberPassword) return;

    if (memberPassword.trim().length < 6) {
      setMemberError('Password must be at least 6 characters.');
      return;
    }

    // Check if email already exists in local profiles list
    const emailExists = profiles.some(p => p.email.toLowerCase() === memberEmail.toLowerCase().trim());
    if (emailExists) {
      setMemberError('An account with this email is already registered.');
      return;
    }

    setMemberLoading(true);
    setMemberError(null);
    setMemberSuccess(false);

    const finalDepts = memberRole === 'super_admin' 
      ? DEPARTMENTS 
      : memberDepts;

    try {
      const { createClient } = await import('@supabase/supabase-js');
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

      if (!supabaseUrl || !supabaseAnonKey) {
        // Mock DB fallback
        const profilesList = localStorage.getItem('mock_profiles') || '[]';
        const list = JSON.parse(profilesList);
        
        if (list.some(p => p.email.toLowerCase() === memberEmail.toLowerCase())) {
          throw new Error('User already exists in mock database');
        }

        const newUser = {
          id: 'user-' + Math.random().toString(36).substr(2, 9),
          email: memberEmail,
          full_name: memberFullName || memberEmail.split('@')[0],
          role: memberRole,
          departments: finalDepts,
          created_at: new Date().toISOString()
        };

        list.push(newUser);
        localStorage.setItem('mock_profiles', JSON.stringify(list));
        
        setProfiles(list);
        setMemberEmail('');
        setMemberFullName('');
        setMemberPassword('Welcome123!');
        setMemberRole('user');
        setMemberDepts([]);
        setMemberSuccess(true);
        setMemberLoading(false);
        return;
      }

      // Live DB Client with persistSession = false
      const tempSupabase = createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false
        }
      });

      const { data: signUpData, error: signUpError } = await tempSupabase.auth.signUp({
        email: memberEmail,
        password: memberPassword,
        options: {
          data: {
            full_name: memberFullName,
            role: memberRole,
            departments: finalDepts
          }
        }
      });

      if (signUpError) {
        throw new Error(signUpError.message);
      }

      // Re-fetch all profiles from backend
      const { data: profilesData, error: profilesError } = await supabase.from('profiles').select('*');
      if (!profilesError && profilesData) {
        setProfiles(profilesData);
      }

      setMemberEmail('');
      setMemberFullName('');
      setMemberPassword('Welcome123!');
      setMemberRole('user');
      setMemberDepts([]);
      setMemberSuccess(true);
      
      // Auto close form on success
      setTimeout(() => setMemberSuccess(false), 4000);
    } catch (err) {
      console.error('Error creating member:', err);
      setMemberError(err.message || 'An error occurred while creating the member.');
    } finally {
      setMemberLoading(false);
    }
  };

  const executeUserAction = async () => {
    if (!actionModal) return;
    const { type, profile, newRole } = actionModal;
    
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
          .update({ role: newRole })
          .eq('id', profile.id);
          
        if (error) throw error;
        
        // Update locally
        setProfiles(prev => prev.map(p => p.id === profile.id ? { ...p, role: newRole } : p));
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

  const parseYouTubeId = (url) => {
    if (!url) return '';
    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
    const match = url.match(regExp);
    return (match && match[2].length === 11) ? match[2] : url.trim();
  };

  const parseTimeToSeconds = (timeStr) => {
    if (!timeStr) return 0;
    if (typeof timeStr === 'number') return timeStr;
    const str = timeStr.toString().trim();
    if (/^\d+$/.test(str)) return parseInt(str, 10);
    
    const parts = str.split(':').map(p => parseInt(p, 10) || 0);
    if (parts.length === 3) {
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    } else if (parts.length === 2) {
      return parts[0] * 60 + parts[1];
    }
    return 0;
  };

  const formatToLocalDatetimeString = (dateObjOrStr) => {
    if (!dateObjOrStr) return '';
    const d = new Date(dateObjOrStr);
    if (isNaN(d.getTime())) return '';
    const pad = (n) => n.toString().padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const formatSecondsToTime = (totalSeconds) => {
    if (!totalSeconds || totalSeconds <= 0) return '';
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

  const autoDetectYouTubeDuration = (url) => {
    const videoId = parseYouTubeId(url);
    if (!videoId || videoId.length !== 11) return;

    if (typeof window !== 'undefined' && !window.YT) {
      if (!document.getElementById('youtube-iframe-api-script')) {
        const tag = document.createElement('script');
        tag.id = 'youtube-iframe-api-script';
        tag.src = 'https://www.youtube.com/iframe_api';
        const firstScriptTag = document.getElementsByTagName('script')[0];
        firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
      }
    }

    const checkYTAndFetch = () => {
      if (typeof window !== 'undefined' && window.YT && window.YT.Player) {
        const tempDiv = document.createElement('div');
        tempDiv.id = `yt-temp-${Date.now()}`;
        tempDiv.style.position = 'absolute';
        tempDiv.style.left = '-9999px';
        tempDiv.style.top = '-9999px';
        tempDiv.style.width = '1px';
        tempDiv.style.height = '1px';
        document.body.appendChild(tempDiv);

        new window.YT.Player(tempDiv.id, {
          videoId: videoId,
          events: {
            onReady: (evt) => {
              try {
                const durationSec = Math.round(evt.target.getDuration());
                if (durationSec > 0) {
                  const mins = Math.round(durationSec / 60);
                  setNewLessonDuration(mins.toString());
                  setDetectedVideoDurationSec(durationSec);
                }
              } catch (e) {}
              try { tempDiv.remove(); } catch (e) {}
            },
            onError: () => {
              try { tempDiv.remove(); } catch (e) {}
            }
          }
        });
      } else if (typeof window !== 'undefined') {
        setTimeout(checkYTAndFetch, 300);
      }
    };

    checkYTAndFetch();
  };

  const updateAutoDuration = (startStr, endStr) => {
    const startSec = parseTimeToSeconds(startStr);
    const endSec = parseTimeToSeconds(endStr);
    if (endSec > startSec) {
      const diffMins = Math.round((endSec - startSec) / 60);
      if (diffMins > 0) {
        setNewLessonDuration(diffMins.toString());
      }
    }
  };

  const resetLessonForm = () => {
    setEditingLesson(null);
    setNewLessonTitle('');
    setNewLessonDesc('');
    setNewLessonUrl('');
    setNewLessonStartTime('');
    setNewLessonEndTime('');
    setNewLessonDuration('10');
    setIsClipMode(false);
    setActiveModuleIdForNewLesson(null);
    setDetectedVideoDurationSec(0);
    setLessonFormError(null);
  };

  const openAddLessonForm = (moduleId) => {
    if (activeModuleIdForNewLesson === moduleId && !editingLesson) {
      resetLessonForm();
    } else {
      setEditingLesson(null);
      setNewLessonTitle('');
      setNewLessonDesc('');
      setNewLessonUrl('');
      setNewLessonStartTime('00:00:00');
      setNewLessonEndTime('');
      setNewLessonDuration('10');
      setIsClipMode(false);
      setActiveModuleIdForNewLesson(moduleId);
      setDetectedVideoDurationSec(0);
      setLessonFormError(null);
    }
  };

  const openEditLessonForm = (moduleId, lesson) => {
    setEditingLesson(lesson);
    setNewLessonTitle(lesson.title || '');
    setNewLessonDesc(lesson.description || '');
    setNewLessonUrl(lesson.video_url || '');
    const startStr = lesson.start_time ? formatSecondsToTime(lesson.start_time) : '';
    const endStr = lesson.end_time ? formatSecondsToTime(lesson.end_time) : '';
    setNewLessonStartTime(startStr);
    setNewLessonEndTime(endStr);
    const durMins = lesson.duration ? Math.round(lesson.duration / 60) : 10;
    setNewLessonDuration(durMins.toString());
    setIsClipMode(!!lesson.end_time || (lesson.start_time && lesson.start_time > 0));
    setActiveModuleIdForNewLesson(moduleId);
    setDetectedVideoDurationSec(0);
    setLessonFormError(null);

    if (lesson.video_url) {
      autoDetectYouTubeDuration(lesson.video_url);
    }
  };

  const handleSelectCourse = async (course, updateUrl = true) => {
    const parsed = parseCourseDepartments(course);
    const finalDepts = parsed.departments;

    if (!isSuperAdmin) {
      if (adminDepts.length === 0) {
        alert("Permission Denied: Your account is not assigned to any department.");
        return;
      }
      const hasAccess = finalDepts.some(d => adminDepts.includes(d));
      if (!hasAccess) {
        alert("Permission Denied: You can only manage courses belonging to your assigned department.");
        return;
      }
    }

    if (updateUrl) {
      router.push(`/admin?courseId=${course.id}`);
    }

    const lockMeta = parseCourseLockMetadata(course);

    setSelectedCourse({ ...course, cleanDescription: parsed.cleanDescription, departments: finalDepts, lockMeta });
    setEditCourseTitle(course.title);
    setEditCourseDesc(parsed.cleanDescription);
    setEditCourseThumb(course.thumbnail_url || '🎙️');
    setEditCourseDepts(finalDepts);
    setEditCourseSortOrder(parsed.sortOrder ? parsed.sortOrder.toString() : '1');
    setEditCourseIsLocked(lockMeta.isLocked);
    setEditCourseLockReason(lockMeta.lockReason);
    setEditCourseLockScheduledAt(lockMeta.lockScheduledAt ? formatToLocalDatetimeString(lockMeta.lockScheduledAt) : '');
    setEditCourseUserOverrides(lockMeta.userOverrides || {});
    setIsEditingCourseInfo(false);
    resetLessonForm();
    setEditingModuleId(null);
    setActiveDeleteTarget(null);
    setLoadingCourseContent(true);
    try {
      const { data: modulesData } = await supabase
        .from('modules')
        .select('*')
        .eq('course_id', course.id);
      
      const sortedMods = modulesData ? modulesData.sort((a, b) => a.sort_order - b.sort_order) : [];
      setSelectedCourseModules(sortedMods);

      if (sortedMods.length > 0) {
        const modIds = sortedMods.map(m => m.id);
        const { data: lessonsData } = await supabase
          .from('lessons')
          .select('*')
          .in('module_id', modIds);
        
        setSelectedCourseLessons(lessonsData ? lessonsData.sort((a, b) => a.sort_order - b.sort_order) : []);
      } else {
        setSelectedCourseLessons([]);
      }
    } catch (err) {
      console.error('Error loading course details:', err);
    } finally {
      setLoadingCourseContent(false);
    }
  };

  const handleCreateModule = async (e) => {
    e.preventDefault();
    if (!newModuleTitle || !selectedCourse) return;

    try {
      const { data, error } = await supabase
        .from('modules')
        .insert({
          course_id: selectedCourse.id,
          title: newModuleTitle,
          sort_order: selectedCourseModules.length + 1
        })
        .select()
        .single();

      if (!error && data) {
        setSelectedCourseModules(prev => [...prev, data]);
        setModules(prev => [...prev, data]);
        setNewModuleTitle('');
      } else {
        console.error('Error creating module:', error);
      }
    } catch (err) {
      console.error('Error creating module:', err);
    }
  };

  const handleCreateLesson = async (e, moduleId) => {
    e.preventDefault();
    if (!newLessonTitle || !newLessonUrl || !selectedCourse) return;

    const parsedVideoId = parseYouTubeId(newLessonUrl);
    const startSec = parseTimeToSeconds(newLessonStartTime);
    const endSec = parseTimeToSeconds(newLessonEndTime);

    const totalVideoLengthSec = detectedVideoDurationSec > 0 ? detectedVideoDurationSec : (parseInt(newLessonDuration || '0') * 60);

    // Validation: Clip split boundaries against actual video duration
    if (isClipMode || startSec > 0 || endSec > 0) {
      if (endSec > 0 && endSec <= startSec) {
        setLessonFormError(`Invalid Split: End time (${formatSecondsToTime(endSec)}) must be after Start time (${formatSecondsToTime(startSec)}).`);
        return;
      }
      if (totalVideoLengthSec > 0) {
        if (startSec >= totalVideoLengthSec) {
          setLessonFormError(`Invalid Split: Start time (${formatSecondsToTime(startSec)}) exceeds total video duration (${formatSecondsToTime(totalVideoLengthSec)}).`);
          return;
        }
        if (endSec > totalVideoLengthSec) {
          setLessonFormError(`Invalid Split: End time (${formatSecondsToTime(endSec)}) exceeds total video duration (${formatSecondsToTime(totalVideoLengthSec)}).`);
          return;
        }
      }
    }
    setLessonFormError(null);

    let durationSeconds = parseInt(newLessonDuration || '0') * 60;
    if (endSec > startSec) {
      durationSeconds = endSec - startSec;
    }

    try {
      const moduleLessons = selectedCourseLessons.filter(l => l.module_id === moduleId);

      const payload = {
        module_id: moduleId,
        title: newLessonTitle,
        description: newLessonDesc || null,
        video_url: parsedVideoId,
        video_source: 'youtube',
        duration: durationSeconds,
        sort_order: moduleLessons.length + 1
      };
      if (startSec > 0) payload.start_time = startSec;
      if (endSec > 0) payload.end_time = endSec;

      let { data, error } = await supabase
        .from('lessons')
        .insert(payload)
        .select()
        .single();

      if (error && (error.message.includes('column') || error.code === 'PGRST204')) {
        delete payload.start_time;
        delete payload.end_time;
        const res = await supabase.from('lessons').insert(payload).select().single();
        data = res.data;
        error = res.error;
      }

      if (!error && data) {
        setSelectedCourseLessons(prev => [...prev, data]);
        setLessons(prev => [...prev, data]);
        resetLessonForm();
      } else {
        console.error('Error creating lesson:', error?.message || error);
      }
    } catch (err) {
      console.error('Error creating lesson:', err);
    }
  };

  const handleUpdateCourseInfo = async (e) => {
    e.preventDefault();
    if (!selectedCourse) return;

    try {
      const lockSettings = {
        isLocked: editCourseIsLocked,
        lockReason: editCourseLockReason,
        lockScheduledAt: editCourseLockScheduledAt ? new Date(editCourseLockScheduledAt).toISOString() : null,
        userOverrides: editCourseUserOverrides
      };

      const sortRankNum = parseInt(editCourseSortOrder || '1', 10);
      const encodedDescWithDepts = encodeCourseDescription(editCourseDesc, editCourseDepts, sortRankNum);
      const finalEncodedDesc = encodeCourseLockMetadata(encodedDescWithDepts, lockSettings);

      const payload = {
        title: editCourseTitle,
        description: finalEncodedDesc,
        thumbnail_url: editCourseThumb
      };

      const { data, error } = await supabase
        .from('courses')
        .update(payload)
        .eq('id', selectedCourse.id)
        .select()
        .single();

      if (!error && data) {
        const parsed = parseCourseDepartments(data);
        const lockMeta = parseCourseLockMetadata(data);
        const updatedObj = { ...data, cleanDescription: parsed.cleanDescription, departments: editCourseDepts, lockMeta };
        setCourses(prev => prev.map(c => c.id === data.id ? updatedObj : c));
        setSelectedCourse(updatedObj);
        setIsEditingCourseInfo(false);
      } else {
        console.error('Error updating course:', error);
      }
    } catch (err) {
      console.error('Error updating course:', err);
    }
  };

  const handleDeleteCourse = async () => {
    if (!selectedCourse) return;

    try {
      const { error } = await supabase
        .from('courses')
        .delete()
        .eq('id', selectedCourse.id);

      if (!error) {
        setCourses(prev => prev.filter(c => c.id !== selectedCourse.id));
        
        const courseModules = modules.filter(m => m.course_id === selectedCourse.id);
        const courseModuleIds = courseModules.map(m => m.id);
        setModules(prev => prev.filter(m => m.course_id !== selectedCourse.id));
        setLessons(prev => prev.filter(l => !courseModuleIds.includes(l.module_id)));

        setSelectedCourse(null);
      } else {
        console.error('Error deleting course:', error);
      }
    } catch (err) {
      console.error('Error deleting course:', err);
    }
  };

  const handleMoveCourseOrder = async (courseToMove, direction) => {
    const parsedCurrent = parseCourseDepartments(courseToMove);
    const dept = parsedCurrent.departments[0] || 'Unassigned';

    // Find and sort all courses belonging to this exact department
    const sameDeptCourses = getSortedCourses(visibleCourses).filter(c => {
      const p = parseCourseDepartments(c);
      const d = p.departments[0] || 'Unassigned';
      return d === dept;
    });

    const index = sameDeptCourses.findIndex(c => c.id === courseToMove.id);
    if (index === -1) return;

    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= sameDeptCourses.length) return;

    const reordered = [...sameDeptCourses];
    const [movedItem] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, movedItem);

    const updates = reordered.map((cObj, i) => {
      const p = parseCourseDepartments(cObj);
      const lockMeta = parseCourseLockMetadata(cObj);
      const newRank = i + 1;
      const encodedDescWithDepts = encodeCourseDescription(p.cleanDescription, p.departments, newRank);
      const finalDesc = encodeCourseLockMetadata(encodedDescWithDepts, lockMeta);
      return supabase.from('courses').update({ description: finalDesc }).eq('id', cObj.id);
    });

    await Promise.all(updates);
    setRefreshTrigger(prev => prev + 1);
  };

  const handleUpdateModule = async (e, moduleId) => {
    e.preventDefault();
    if (!editingModuleTitle) return;

    try {
      const { data, error } = await supabase
        .from('modules')
        .update({ title: editingModuleTitle })
        .eq('id', moduleId)
        .select()
        .single();

      if (!error && data) {
        setSelectedCourseModules(prev => prev.map(m => m.id === moduleId ? data : m));
        setModules(prev => prev.map(m => m.id === moduleId ? data : m));
        setEditingModuleId(null);
        setEditingModuleTitle('');
      } else {
        console.error('Error updating module:', error);
      }
    } catch (err) {
      console.error('Error updating module:', err);
    }
  };

  const handleDeleteModule = async (moduleId) => {
    try {
      const { error } = await supabase
        .from('modules')
        .delete()
        .eq('id', moduleId);

      if (!error) {
        setSelectedCourseModules(prev => prev.filter(m => m.id !== moduleId));
        setModules(prev => prev.filter(m => m.id !== moduleId));
        
        setSelectedCourseLessons(prev => prev.filter(l => l.module_id !== moduleId));
        setLessons(prev => prev.filter(l => l.module_id !== moduleId));
      } else {
        console.error('Error deleting module:', error);
      }
    } catch (err) {
      console.error('Error deleting module:', err);
    }
  };

  const handleUpdateLesson = async (e, lessonId) => {
    e.preventDefault();
    if (!newLessonTitle || !newLessonUrl) return;

    const parsedVideoId = parseYouTubeId(newLessonUrl);
    const startSec = parseTimeToSeconds(newLessonStartTime);
    const endSec = parseTimeToSeconds(newLessonEndTime);

    const totalVideoLengthSec = detectedVideoDurationSec > 0 ? detectedVideoDurationSec : (parseInt(newLessonDuration || '0') * 60);

    // Validation: Clip split boundaries against actual video duration
    if (isClipMode || startSec > 0 || endSec > 0) {
      if (endSec > 0 && endSec <= startSec) {
        setLessonFormError(`Invalid Split: End time (${formatSecondsToTime(endSec)}) must be after Start time (${formatSecondsToTime(startSec)}).`);
        return;
      }
      if (totalVideoLengthSec > 0) {
        if (startSec >= totalVideoLengthSec) {
          setLessonFormError(`Invalid Split: Start time (${formatSecondsToTime(startSec)}) exceeds total video duration (${formatSecondsToTime(totalVideoLengthSec)}).`);
          return;
        }
        if (endSec > totalVideoLengthSec) {
          setLessonFormError(`Invalid Split: End time (${formatSecondsToTime(endSec)}) exceeds total video duration (${formatSecondsToTime(totalVideoLengthSec)}).`);
          return;
        }
      }
    }
    setLessonFormError(null);

    let durationSeconds = parseInt(newLessonDuration || '0') * 60;
    if (endSec > startSec) {
      durationSeconds = endSec - startSec;
    }

    try {
      const payload = {
        title: newLessonTitle,
        description: newLessonDesc || null,
        video_url: parsedVideoId,
        duration: durationSeconds
      };
      if (startSec > 0) payload.start_time = startSec;
      if (endSec > 0) payload.end_time = endSec;

      let { data, error } = await supabase
        .from('lessons')
        .update(payload)
        .eq('id', lessonId)
        .select()
        .single();

      if (error && (error.message.includes('column') || error.code === 'PGRST204')) {
        delete payload.start_time;
        delete payload.end_time;
        const res = await supabase.from('lessons').update(payload).eq('id', lessonId).select().single();
        data = res.data;
        error = res.error;
      }

      if (!error && data) {
        setSelectedCourseLessons(prev => prev.map(l => l.id === lessonId ? data : l));
        setLessons(prev => prev.map(l => l.id === lessonId ? data : l));
        resetLessonForm();
      } else {
        console.error('Error updating lesson:', error?.message || error);
      }
    } catch (err) {
      console.error('Error updating lesson:', err);
    }
  };

  const handleDeleteLesson = async (lessonId) => {
    try {
      const { error } = await supabase
        .from('lessons')
        .delete()
        .eq('id', lessonId);

      if (!error) {
        setSelectedCourseLessons(prev => prev.filter(l => l.id !== lessonId));
        setLessons(prev => prev.filter(l => l.id !== lessonId));
      } else {
        console.error('Error deleting lesson:', error);
      }
    } catch (err) {
      console.error('Error deleting lesson:', err);
    }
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

  // Helper to compile statistics for each student (scoped to viewing Admin's assigned department)
  const getStudentMetrics = (studentId) => {
    const student = profiles.find(p => p.id === studentId);
    if (!student) return { totalWatched: 0, courseStats: [] };

    // Viewer department scope (Super Admin sees all student department courses; regular Admin ONLY sees courses in Admin's department)
    const isViewerSuperAdmin = currentUser?.role === 'super_admin';

    const allowedCourses = courses.filter(course => {
      // Exclude locked courses from active metrics calculations while locked for that student
      const lockStatus = evaluateCourseLockStatus(course, studentId, student.role);
      if (lockStatus.isLocked) return false;

      const studentDepts = Array.isArray(student.departments) ? student.departments : [];
      if (studentDepts.length === 0) return false;

      const courseDepts = Array.isArray(course.departments) ? course.departments : [];
      if (courseDepts.length === 0) return false;

      // Student MUST belong to at least one department assigned to the course
      const studentBelongsToCourse = courseDepts.some(dept => studentDepts.includes(dept));
      if (!studentBelongsToCourse) return false;

      if (isViewerSuperAdmin) return true;

      if (adminDepts.length === 0) return false;
      return courseDepts.some(dept => adminDepts.includes(dept));
    });

    const validCourseIds = allowedCourses.map(c => c.id);
    const validCourseModules = modules.filter(m => validCourseIds.includes(m.course_id));
    const validModuleIds = validCourseModules.map(m => m.id);
    const validLessons = lessons.filter(l => validModuleIds.includes(l.module_id));
    const validLessonIds = validLessons.map(l => l.id);

    // Total student watch time ONLY on allowed department courses for this viewing Admin
    const studentLogs = timeLogs.filter(l => l.user_id === studentId && validLessonIds.includes(l.lesson_id));
    const totalWatched = studentLogs.reduce((acc, curr) => acc + curr.seconds_watched, 0);

    // Progress list for student ONLY on allowed department courses for this viewing Admin
    const studentProgress = progressList.filter(p => p.user_id === studentId && p.completed && validLessonIds.includes(p.lesson_id));

    // Group progress by allowed courses
    const courseStats = [];

    allowedCourses.forEach(course => {
      const courseModules = modules.filter(m => m.course_id === course.id);
      const courseModuleIds = courseModules.map(m => m.id);
      const courseLessons = lessons.filter(l => courseModuleIds.includes(l.module_id));

      const totalLessons = courseLessons.length;
      if (totalLessons === 0) return;

      const hasStarted = courseLessons.some(cl => 
        studentProgress.some(p => p.lesson_id === cl.id) ||
        studentLogs.some(l => l.lesson_id === cl.id && l.seconds_watched > 0)
      );

      if (!hasStarted) return;

      const completedCount = courseLessons.filter(cl => 
        studentProgress.some(p => p.lesson_id === cl.id)
      ).length;

      const percentage = Math.round((completedCount / totalLessons) * 100);

      courseStats.push({
        courseTitle: course.title,
        completed: completedCount,
        total: totalLessons,
        percentage
      });
    });

    return {
      totalWatched,
      courseStats
    };
  };

  const getVisibleProfiles = () => {
    let baseProfiles = profiles.filter(p => {
      if (p.id === currentUser?.id) return false;
      if (isSuperAdmin) return true;

      if (currentUser?.role === 'admin') {
        // Regular Admins can ONLY see regular student members (role === 'user') in their department
        if (p.role !== 'user') return false; // Hide Super Admins & other Admins
        if (adminDepts.length === 0) return false;
        const userDepts = Array.isArray(p.departments) ? p.departments : [];
        if (userDepts.length === 0) return false;
        return userDepts.some(dept => adminDepts.includes(dept));
      }
      return false;
    });

    // 1. Department Filter (ONLY for Super Admin)
    if (isSuperAdmin && selectedDeptFilter !== 'All') {
      baseProfiles = baseProfiles.filter(p => {
        const pDepts = Array.isArray(p.departments) ? p.departments : [];
        return pDepts.includes(selectedDeptFilter);
      });
    }

    // 2. Real-time Search Filter (Name or Email)
    if (searchQuery.trim() !== '') {
      const q = searchQuery.toLowerCase().trim();
      baseProfiles = baseProfiles.filter(p => {
        const nameMatch = (p.full_name || '').toLowerCase().includes(q);
        const emailMatch = (p.email || '').toLowerCase().includes(q);
        return nameMatch || emailMatch;
      });
    }

    return baseProfiles;
  };

  const visibleProfiles = getVisibleProfiles();

  if (loading) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
          <div style={{ width: '40px', height: '40px', border: '3px solid var(--card-border)', borderTopColor: 'var(--accent)', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
          <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Loading Administration Portal...</span>
        </div>
      </div>
    );
  }

  return (
    <>
      <div 
      style={{
        flex: 1,
        padding: 'var(--page-padding-y) var(--page-padding-x)',
        maxWidth: '1200px',
        margin: '0 auto',
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: '32px'
      }}
      className="animate-fade-in"
    >
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
        <div className="admin-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--accent-text)' }}>
            <ShieldCheck size={20} />
            <span style={{ fontSize: '0.85rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em' }}>
              Administrative Portal
            </span>
          </div>
          <h1 style={{ fontSize: '2.5rem', fontWeight: 800, color: 'var(--foreground)', marginTop: '4px', lineHeight: 1.1 }}>
            Enterprise Analytics & Content
          </h1>
        </div>
      </div>

      {/* Tabs */}
      <div className="admin-tabs" style={{ display: 'flex', borderBottom: '1px solid var(--card-border)', gap: '24px' }}>
        <button
          onClick={() => setActiveTab('analytics')}
          style={{
            padding: '12px 4px',
            background: 'none',
            border: 'none',
            fontSize: '1rem',
            fontWeight: 700,
            color: activeTab === 'analytics' ? 'var(--accent-text)' : 'var(--text-muted)',
            borderBottom: activeTab === 'analytics' ? '2px solid var(--accent)' : '2px solid transparent',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            transition: 'var(--transition-smooth)'
          }}
        >
          <BarChart3 size={18} />
          Learner Progress Analytics
        </button>

        <button
          onClick={() => setActiveTab('courses')}
          style={{
            padding: '12px 4px',
            background: 'none',
            border: 'none',
            fontSize: '1rem',
            fontWeight: 700,
            color: activeTab === 'courses' ? 'var(--accent-text)' : 'var(--text-muted)',
            borderBottom: activeTab === 'courses' ? '2px solid var(--accent)' : '2px solid transparent',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            transition: 'var(--transition-smooth)'
          }}
        >
          <Film size={18} />
          Course Creator
        </button>
      </div>

      {/* Tab Contents */}
      {activeTab === 'analytics' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {/* Overview Stat Widgets */}
          <div className="admin-stats-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '20px' }}>
            <div className="glass" style={{ padding: '20px', borderRadius: 'var(--border-radius-md)' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Total Registered Staff</span>
              <h2 style={{ fontSize: '1.8rem', fontWeight: 800, marginTop: '4px' }}>{visibleProfiles.length}</h2>
            </div>
            <div className="glass" style={{ padding: '20px', borderRadius: 'var(--border-radius-md)' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Active Courses Hosted</span>
              <h2 style={{ fontSize: '1.8rem', fontWeight: 800, marginTop: '4px' }}>{visibleCourses.length}</h2>
            </div>
            <div className="glass" style={{ padding: '20px', borderRadius: 'var(--border-radius-md)' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Total View Time Logged</span>
              <h2 style={{ fontSize: '1.8rem', fontWeight: 800, marginTop: '4px' }}>
                {formatTime(visibleProfiles.reduce((acc, student) => acc + getStudentMetrics(student.id).totalWatched, 0))}
              </h2>
            </div>
          </div>

          {/* Member Registration Module (Super Admin Only) */}
          {currentUser && currentUser.role === 'super_admin' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
                <button
                  onClick={() => setShowAddMemberForm(!showAddMemberForm)}
                  style={{
                    padding: '10px 16px',
                    borderRadius: 'var(--border-radius-sm)',
                    border: '1px solid var(--card-border)',
                    background: 'var(--card-bg)',
                    color: 'var(--foreground)',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    transition: 'var(--transition-smooth)'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(212, 172, 144, 0.05)'}
                  onMouseLeave={(e) => e.currentTarget.style.background = 'var(--card-bg)'}
                >
                  <Plus size={16} />
                  {showAddMemberForm ? 'Close Registration Panel' : 'Register New Team Member'}
                </button>
              </div>

              {showAddMemberForm && (
                <div 
                  className="glass animate-fade-in"
                  style={{
                    padding: '24px',
                    borderRadius: 'var(--border-radius-md)',
                    border: '1px solid var(--card-border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '16px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', borderBottom: '1px solid var(--card-border)', paddingBottom: '12px', marginBottom: '4px' }}>
                    <ShieldCheck size={18} style={{ color: 'var(--accent-text)' }} />
                    <h4 style={{ fontWeight: 800, fontSize: '1.1rem' }}>Create Employee Account</h4>
                  </div>

                  {memberError && (
                    <div style={{ padding: '10px 14px', background: 'rgba(230, 70, 70, 0.1)', border: '1px solid rgba(230, 70, 70, 0.3)', color: '#d32f2f', borderRadius: 'var(--border-radius-sm)', fontSize: '0.85rem' }}>
                      {memberError}
                    </div>
                  )}

                  {memberSuccess && (
                    <div style={{ padding: '10px 14px', background: 'rgba(212, 172, 144, 0.1)', border: '1px solid var(--accent)', color: 'var(--accent-text)', borderRadius: 'var(--border-radius-sm)', fontSize: '0.85rem', fontWeight: 600 }}>
                      User account successfully created!
                    </div>
                  )}

                  <form onSubmit={handleCreateMember} className="admin-member-form" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', alignItems: 'end' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>Full Name</label>
                      <input
                        type="text"
                        placeholder="e.g. Michael Scott"
                        value={memberFullName}
                        onChange={(e) => setMemberFullName(e.target.value)}
                        required
                        style={{
                          padding: '10px',
                          borderRadius: 'var(--border-radius-sm)',
                          border: '1px solid var(--card-border)',
                          background: 'var(--input-bg)',
                          color: 'var(--foreground)',
                          fontSize: '0.88rem',
                          outline: 'none'
                        }}
                      />
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>Email Address</label>
                      <input
                        type="email"
                        placeholder="name@myide.com"
                        value={memberEmail}
                        onChange={(e) => setMemberEmail(e.target.value)}
                        required
                        style={{
                          padding: '10px',
                          borderRadius: 'var(--border-radius-sm)',
                          border: '1px solid var(--card-border)',
                          background: 'var(--input-bg)',
                          color: 'var(--foreground)',
                          fontSize: '0.88rem',
                          outline: 'none'
                        }}
                      />
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>Temporary Password</label>
                      <input
                        type="text"
                        value={memberPassword}
                        onChange={(e) => setMemberPassword(e.target.value)}
                        required
                        style={{
                          padding: '10px',
                          borderRadius: 'var(--border-radius-sm)',
                          border: '1px solid var(--card-border)',
                          background: 'var(--input-bg)',
                          color: 'var(--foreground)',
                          fontSize: '0.88rem',
                          outline: 'none'
                        }}
                      />
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>Account Access Level</label>
                      <select
                        value={memberRole}
                        onChange={(e) => setMemberRole(e.target.value)}
                        style={{
                          padding: '10px',
                          borderRadius: 'var(--border-radius-sm)',
                          border: '1px solid var(--card-border)',
                          background: 'var(--input-bg)',
                          color: 'var(--foreground)',
                          fontSize: '0.88rem',
                          outline: 'none',
                          cursor: 'pointer'
                        }}
                      >
                        <option value="user">User / Student</option>
                        <option value="admin">Content Admin</option>
                        <option value="super_admin">Super Admin</option>
                      </select>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', gridColumn: '1 / -1', marginTop: '8px' }}>
                      <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>Departments (Select multiple)</label>
                      <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', marginTop: '4px' }}>
                        {DEPARTMENTS.map(dept => (
                          <label key={dept} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={memberDepts.includes(dept)}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setMemberDepts(prev => [...prev, dept]);
                                } else {
                                  setMemberDepts(prev => prev.filter(d => d !== dept));
                                }
                              }}
                              style={{ cursor: 'pointer' }}
                            />
                            {dept}
                          </label>
                        ))}
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={memberLoading}
                      style={{
                        padding: '12px',
                        borderRadius: 'var(--border-radius-sm)',
                        border: 'none',
                        background: 'var(--accent)',
                        color: 'var(--primary-button-text)',
                        fontWeight: 700,
                        fontSize: '0.88rem',
                        transition: 'var(--transition-smooth)',
                        cursor: memberLoading ? 'not-allowed' : 'pointer'
                      }}
                      onMouseEnter={(e) => { if (!memberLoading) e.currentTarget.style.background = 'var(--accent-hover)'; }}
                      onMouseLeave={(e) => { if (!memberLoading) e.currentTarget.style.background = 'var(--accent)'; }}
                    >
                      {memberLoading ? 'Creating...' : 'Create Account'}
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}

          {/* Student List & Metrics Table */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Users size={20} style={{ color: 'var(--accent-text)' }} />
                <h3 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Employee Training Records</h3>
              </div>
              <button
                onClick={() => setRefreshTrigger(prev => prev + 1)}
                style={{
                  padding: '6px 12px',
                  borderRadius: 'var(--border-radius-sm)',
                  border: '1px solid var(--card-border)',
                  background: 'var(--card-bg)',
                  color: 'var(--foreground)',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  transition: 'var(--transition-smooth)'
                }}
                onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(212, 172, 144, 0.05)'}
                onMouseLeave={(e) => e.currentTarget.style.background = 'var(--card-bg)'}
              >
                <svg 
                  width="12" 
                  height="12" 
                  viewBox="0 0 24 24" 
                  fill="none" 
                  stroke="currentColor" 
                  strokeWidth="3" 
                  strokeLinecap="round" 
                  strokeLinejoin="round"
                >
                  <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/>
                </svg>
                Refresh Data
              </button>
            </div>

            {/* Controls: Search Bar & Department Filter (Super Admin Only) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {/* Search Bar */}
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center', width: '100%' }}>
                <Search size={16} style={{ position: 'absolute', left: '12px', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  placeholder="Search employees by name or email address..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px 12px 10px 38px',
                    borderRadius: 'var(--border-radius-sm)',
                    border: '1px solid var(--card-border)',
                    background: 'var(--input-bg)',
                    color: 'var(--foreground)',
                    fontSize: '0.88rem',
                    outline: 'none'
                  }}
                  onFocus={(e) => e.target.style.borderColor = 'var(--accent)'}
                  onBlur={(e) => e.target.style.borderColor = 'var(--card-border)'}
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    style={{ position: 'absolute', right: '10px', background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Department Filter Tabs (Only Visible for Super Admin) */}
              {isSuperAdmin && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', paddingTop: '4px' }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px', marginRight: '4px' }}>
                    <Filter size={12} />
                    Department:
                  </span>
                  {DEPARTMENTS_WITH_ALL.map(dept => {
                    const isSelected = selectedDeptFilter === dept;
                    return (
                      <button
                        key={dept}
                        onClick={() => setSelectedDeptFilter(dept)}
                        style={{
                          padding: '6px 14px',
                          borderRadius: '99px',
                          border: isSelected ? '1px solid var(--accent)' : '1px solid var(--card-border)',
                          background: isSelected ? 'var(--accent-faint)' : 'var(--card-bg)',
                          color: isSelected ? 'var(--accent-text)' : 'var(--text-muted)',
                          fontSize: '0.78rem',
                          fontWeight: isSelected ? 700 : 600,
                          cursor: 'pointer',
                          transition: 'var(--transition-smooth)'
                        }}
                      >
                        {dept === 'All' ? 'All Departments' : dept}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div 
              className="glass" 
              style={{ 
                borderRadius: 'var(--border-radius-md)', 
                overflow: 'hidden',
                border: '1px solid var(--card-border)'
              }}
            >
              {visibleProfiles.length === 0 ? (
                <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  No employee accounts found.
                </div>
              ) : (
                <div className="admin-table-wrapper" style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '900px' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--card-border)', background: 'rgba(212, 172, 144, 0.02)' }}>
                        <th style={{ padding: '16px 24px', fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Employee</th>
                        <th style={{ padding: '16px 24px', fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Departments</th>
                        <th style={{ padding: '16px 24px', fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Total Study Time</th>
                        <th style={{ padding: '16px 24px', fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Course Progress</th>
                        <th style={{ padding: '16px 24px', fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Permissions / Role</th>
                        {currentUser?.role === 'super_admin' && (
                          <th style={{ padding: '16px 24px', fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Actions</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {visibleProfiles.map(student => {
                        const metrics = getStudentMetrics(student.id);
                        return (
                          <tr key={student.id} style={{ borderBottom: '1px solid var(--card-border)', transition: 'var(--transition-smooth)' }} onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(212,172,144,0.02)'} onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}>
                            <td style={{ padding: '20px 24px' }}>
                              <div style={{ display: 'flex', flexDirection: 'column' }}>
                                <span style={{ fontWeight: 700, fontSize: '1rem' }}>{student.full_name || 'Anonymous Student'}</span>
                                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{student.email}</span>
                              </div>
                            </td>

                            <td style={{ padding: '20px 24px' }}>
                              {currentUser?.role === 'super_admin' ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                  {DEPARTMENTS.map(dept => {
                                    const isMember = Array.isArray(student.departments) && student.departments.includes(dept);
                                    return (
                                      <label key={dept} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', cursor: 'pointer', fontWeight: 500 }}>
                                        <input
                                          type="checkbox"
                                          checked={isMember}
                                          onChange={(e) => handleToggleDepartment(student.id, student.departments || [], dept, e.target.checked)}
                                          style={{ cursor: 'pointer' }}
                                        />
                                        {dept}
                                      </label>
                                    );
                                  })}
                                </div>
                              ) : (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', maxWidth: '200px' }}>
                                  {Array.isArray(student.departments) && student.departments.length > 0 ? (
                                    student.departments.map(dept => (
                                      <span 
                                        key={dept} 
                                        style={{ 
                                          padding: '4px 8px', 
                                          borderRadius: '12px', 
                                          background: 'var(--accent-faint)', 
                                          color: 'var(--foreground)', 
                                          fontSize: '0.72rem',
                                          fontWeight: 750
                                        }}
                                      >
                                        {dept}
                                      </span>
                                    ))
                                  ) : (
                                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                                      No departments
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>
                            
                            <td style={{ padding: '20px 24px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <Clock size={16} style={{ color: 'var(--accent-text)' }} />
                                <span style={{ fontWeight: 600 }}>{formatTime(metrics.totalWatched)}</span>
                              </div>
                            </td>
                            
                            <td style={{ padding: '20px 24px' }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: '350px' }}>
                                {metrics.courseStats.length === 0 ? (
                                  <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                                    No courses started yet.
                                  </span>
                                ) : (
                                  metrics.courseStats.map((stat, idx) => (
                                    <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', fontWeight: 600 }}>
                                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '180px' }} title={stat.courseTitle}>{stat.courseTitle}</span>
                                        <span style={{ color: 'var(--accent-text)' }}>{stat.completed}/{stat.total} ({stat.percentage}%)</span>
                                      </div>
                                      <div style={{ width: '100%', height: '4px', background: 'rgba(212, 172, 144, 0.1)', borderRadius: '2px', overflow: 'hidden' }}>
                                        <div style={{ width: `${stat.percentage}%`, height: '100%', background: 'var(--accent)', borderRadius: '2px' }} />
                                      </div>
                                    </div>
                                  ))
                                )}
                              </div>
                            </td>

                            <td style={{ padding: '20px 24px' }}>
                              {currentUser?.role === 'super_admin' ? (
                                <select
                                  value={student.role}
                                  onChange={(e) => {
                                    const targetRole = e.target.value;
                                    setInputVal(targetRole);
                                    setActionModal({ type: 'role', profile: student, newRole: targetRole });
                                    setActionError(null);
                                  }}
                                  style={{
                                    padding: '8px 12px',
                                    borderRadius: 'var(--border-radius-sm)',
                                    border: '1px solid var(--card-border)',
                                    background: 'var(--input-bg)',
                                    color: 'var(--foreground)',
                                    fontWeight: 600,
                                    fontSize: '0.85rem',
                                    outline: 'none',
                                    cursor: 'pointer'
                                  }}
                                >
                                  <option value="user">User / Student</option>
                                  <option value="admin">Content Admin</option>
                                  <option value="super_admin">Super Admin</option>
                                </select>
                              ) : (
                                <span style={{
                                  fontSize: '0.85rem',
                                  fontWeight: 700,
                                  textTransform: 'uppercase',
                                  color: student.role === 'super_admin' ? 'var(--accent-text)' : student.role === 'admin' ? 'var(--text-muted)' : 'inherit'
                                }}>
                                  {student.role === 'super_admin' ? 'Super Admin' : student.role === 'admin' ? 'Content Admin' : 'User / Student'}
                                </span>
                              )}
                            </td>

                            {currentUser?.role === 'super_admin' && (
                              <td style={{ padding: '20px 24px' }}>
                                {student.id !== currentUser?.id ? (
                                  <div style={{ display: 'flex', gap: '8px' }}>
                                    <button
                                      onClick={() => {
                                        setActionModal({ type: 'password', profile: student });
                                        setInputVal('');
                                        setActionError(null);
                                      }}
                                      style={{
                                        background: 'transparent',
                                        border: '1px solid var(--accent)',
                                        borderRadius: 'var(--border-radius-sm)',
                                        padding: '6px 12px',
                                        color: 'var(--accent-text)',
                                        fontSize: '0.8rem',
                                        fontWeight: 600,
                                        cursor: 'pointer',
                                        transition: 'var(--transition-smooth)'
                                      }}
                                      onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(212, 172, 144, 0.05)'}
                                      onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                                    >
                                      Password
                                    </button>
                                    <button
                                      onClick={() => {
                                        setActionModal({ type: 'delete', profile: student });
                                        setActionError(null);
                                      }}
                                      style={{
                                        background: 'transparent',
                                        border: '1px solid #ef4444',
                                        borderRadius: 'var(--border-radius-sm)',
                                        padding: '6px 12px',
                                        color: '#ef4444',
                                        fontSize: '0.8rem',
                                        fontWeight: 600,
                                        cursor: 'pointer',
                                        transition: 'var(--transition-smooth)'
                                      }}
                                      onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(239, 68, 68, 0.05)'}
                                      onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                                    >
                                      Delete
                                    </button>
                                  </div>
                                ) : (
                                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                                    Current Account
                                  </span>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : selectedCourse ? (
        // Render Course Content Editor
        <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {/* Back Navigation Button */}
          <button
            onClick={handleBackToDirectory}
            style={{
              alignSelf: 'flex-start',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: 'var(--accent-faint)',
              border: '1px solid var(--accent)',
              color: 'var(--accent-text)',
              padding: '8px 14px',
              borderRadius: 'var(--border-radius-sm)',
              fontWeight: 700,
              fontSize: '0.85rem',
              cursor: 'pointer',
              transition: 'var(--transition-smooth)'
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--accent)'; e.currentTarget.style.color = 'var(--primary-button-text)'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--accent-faint)'; e.currentTarget.style.color = 'var(--accent-text)'; }}
          >
            <ArrowLeft size={16} />
            Back to Course Creator Directory
          </button>

          {/* Back Navigation Bar & Course CRUD */}
          <div className="glass" style={{ padding: '24px', borderRadius: 'var(--border-radius-md)', border: '1px solid var(--card-border)', marginBottom: '8px' }}>
            {isEditingCourseInfo ? (
              <form onSubmit={handleUpdateCourseInfo} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: '1 1 300px' }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>Edit Course Title</label>
                    <input
                      type="text"
                      value={editCourseTitle}
                      onChange={(e) => setEditCourseTitle(e.target.value)}
                      required
                      style={{
                        padding: '10px',
                        borderRadius: 'var(--border-radius-sm)',
                        border: '1px solid var(--card-border)',
                        background: 'var(--input-bg)',
                        color: 'var(--foreground)',
                        fontSize: '0.9rem',
                        outline: 'none'
                      }}
                    />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: '1 1 300px' }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>Edit Thumbnail Image URL</label>
                    <input
                      type="text"
                      value={editCourseThumb}
                      onChange={(e) => setEditCourseThumb(e.target.value)}
                      required
                      style={{
                        padding: '10px',
                        borderRadius: 'var(--border-radius-sm)',
                        border: '1px solid var(--card-border)',
                        background: 'var(--input-bg)',
                        color: 'var(--foreground)',
                        fontSize: '0.9rem',
                        outline: 'none'
                      }}
                    />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: '0 0 140px' }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>Display Rank / Order</label>
                    <input
                      type="number"
                      min="1"
                      placeholder="1"
                      value={editCourseSortOrder}
                      onChange={(e) => setEditCourseSortOrder(e.target.value)}
                      style={{
                        padding: '10px',
                        borderRadius: 'var(--border-radius-sm)',
                        border: '1px solid var(--card-border)',
                        background: 'var(--input-bg)',
                        color: 'var(--foreground)',
                        fontSize: '0.9rem',
                        outline: 'none'
                      }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>Edit Description</label>
                  <textarea
                    value={editCourseDesc}
                    onChange={(e) => setEditCourseDesc(e.target.value)}
                    rows={3}
                    style={{
                      padding: '10px',
                      borderRadius: 'var(--border-radius-sm)',
                      border: '1px solid var(--card-border)',
                      background: 'var(--input-bg)',
                      color: 'var(--foreground)',
                      fontSize: '0.9rem',
                      outline: 'none',
                      resize: 'vertical'
                    }}
                  />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>Edit Assigned Departments</label>
                  {availableDepts.length === 0 ? (
                    <div style={{ fontSize: '0.8rem', color: '#ef4444', fontWeight: 600 }}>
                      ⚠️ You have no assigned departments to edit this course. Contact a Super Admin.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', marginTop: '4px' }}>
                      {availableDepts.map(dept => (
                        <label key={dept} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', cursor: 'pointer', fontWeight: 500 }}>
                          <input
                            type="checkbox"
                            checked={editCourseDepts.includes(dept)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setEditCourseDepts(prev => [...prev, dept]);
                              } else {
                                setEditCourseDepts(prev => prev.filter(d => d !== dept));
                              }
                            }}
                            style={{ cursor: 'pointer' }}
                          />
                          {dept}
                        </label>
                      ))}
                    </div>
                  )}
                </div>
                {/* Course Locking & Scheduling Controls */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '16px', borderRadius: 'var(--border-radius-sm)', border: '1px solid var(--card-border)', background: 'rgba(212, 172, 144, 0.05)', marginTop: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.88rem', fontWeight: 700, cursor: 'pointer', color: editCourseIsLocked ? '#ef4444' : 'var(--foreground)' }}>
                      <input
                        type="checkbox"
                        checked={editCourseIsLocked}
                        onChange={(e) => setEditCourseIsLocked(e.target.checked)}
                        style={{ cursor: 'pointer', width: '16px', height: '16px' }}
                      />
                      <Lock size={16} />
                      Lock Course Access Global Switch
                    </label>
                    <span style={{ fontSize: '0.75rem', fontWeight: 700, color: editCourseIsLocked ? '#ef4444' : 'var(--accent-text)', background: editCourseIsLocked ? 'rgba(239,68,68,0.1)' : 'var(--accent-faint)', padding: '2px 8px', borderRadius: '4px' }}>
                      {editCourseIsLocked ? 'LOCKED FOR ALL' : 'ACTIVE / UNLOCKED'}
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>Custom Lock Reason / Message</label>
                    <input
                      type="text"
                      placeholder="e.g. This course has been locked by the administrator."
                      value={editCourseLockReason}
                      onChange={(e) => setEditCourseLockReason(e.target.value)}
                      style={{
                        padding: '8px 12px',
                        borderRadius: 'var(--border-radius-sm)',
                        border: '1px solid var(--card-border)',
                        background: 'var(--input-bg)',
                        color: 'var(--foreground)',
                        fontSize: '0.85rem',
                        outline: 'none'
                      }}
                    />
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Calendar size={14} />
                      Scheduled Auto-Lock Date & Time (Deadline)
                    </label>
                    
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                      <input
                        type="datetime-local"
                        value={editCourseLockScheduledAt}
                        onChange={(e) => setEditCourseLockScheduledAt(e.target.value)}
                        onClick={(e) => {
                          try { e.target.showPicker?.(); } catch (err) {}
                        }}
                        style={{
                          padding: '8px 12px',
                          borderRadius: 'var(--border-radius-sm)',
                          border: '1px solid var(--card-border)',
                          background: 'var(--input-bg)',
                          color: 'var(--foreground)',
                          fontSize: '0.85rem',
                          outline: 'none',
                          cursor: 'pointer',
                          colorScheme: 'dark',
                          flex: '1 1 200px'
                        }}
                      />

                      {/* Quick Deadline Preset Selector Buttons */}
                      <button
                        type="button"
                        onClick={() => {
                          const dt = new Date(Date.now() + 24 * 3600 * 1000);
                          dt.setHours(23, 59, 0, 0);
                          setEditCourseLockScheduledAt(formatToLocalDatetimeString(dt));
                        }}
                        style={{ padding: '6px 10px', borderRadius: '4px', border: '1px solid var(--card-border)', background: 'var(--card-bg)', color: 'var(--accent-text)', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        +24h (11:59 PM)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const dt = new Date(Date.now() + 3 * 24 * 3600 * 1000);
                          dt.setHours(23, 59, 0, 0);
                          setEditCourseLockScheduledAt(formatToLocalDatetimeString(dt));
                        }}
                        style={{ padding: '6px 10px', borderRadius: '4px', border: '1px solid var(--card-border)', background: 'var(--card-bg)', color: 'var(--accent-text)', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        +3 Days (11:59 PM)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const dt = new Date(Date.now() + 7 * 24 * 3600 * 1000);
                          dt.setHours(23, 59, 0, 0);
                          setEditCourseLockScheduledAt(formatToLocalDatetimeString(dt));
                        }}
                        style={{ padding: '6px 10px', borderRadius: '4px', border: '1px solid var(--card-border)', background: 'var(--card-bg)', color: 'var(--accent-text)', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        +1 Week (11:59 PM)
                      </button>
                      {editCourseLockScheduledAt ? (
                        <button
                          type="button"
                          onClick={() => setEditCourseLockScheduledAt('')}
                          style={{ padding: '6px 10px', borderRadius: '4px', border: '1px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.1)', color: '#ef4444', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer' }}
                        >
                          Clear
                        </button>
                      ) : null}
                    </div>

                    {editCourseLockScheduledAt && (
                      <span style={{ fontSize: '0.72rem', color: 'var(--accent-text)', fontWeight: 600 }}>
                        ✓ Course will automatically lock on: {new Date(editCourseLockScheduledAt).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    )}
                  </div>

                  {/* Individual Student Overrides Section */}
                  <div style={{ marginTop: '8px', borderTop: '1px solid var(--card-border)', paddingTop: '12px' }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--accent-text)' }}>
                      <Unlock size={14} />
                      Individual Student Access Exceptions (Grant Specific Unlocks/Locks)
                    </label>
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '8px' }}>
                      Showing students belonging to this course's assigned department(s) (<b>{editCourseDepts.join(', ') || 'All Departments'}</b>):
                    </p>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '200px', overflowY: 'auto' }}>
                      {(() => {
                        const concernedStudents = profiles.filter(p => {
                          if (p.role === 'super_admin') return false;
                          const studentDepts = Array.isArray(p.departments) ? p.departments : [];
                          if (editCourseDepts.length === 0) return true;
                          return studentDepts.some(d => editCourseDepts.includes(d));
                        });

                        if (concernedStudents.length === 0) {
                          return (
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontStyle: 'italic', padding: '8px' }}>
                              No students are currently assigned to department(s): {editCourseDepts.join(', ') || 'None'}.
                            </div>
                          );
                        }

                        return concernedStudents.map(student => {
                          const currentOverride = editCourseUserOverrides[student.id] || 'default';
                          const studentDeptsStr = (Array.isArray(student.departments) && student.departments.length > 0)
                            ? student.departments.join(', ')
                            : 'No Dept';

                          return (
                            <div key={student.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'var(--card-bg)', padding: '6px 10px', borderRadius: '4px', border: '1px solid var(--card-border)' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                                  {student.full_name || student.email}
                                </span>
                                <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--accent-text)', background: 'var(--accent-faint)', padding: '1px 6px', borderRadius: '4px' }}>
                                  {studentDeptsStr}
                                </span>
                              </div>
                              <select
                                value={currentOverride}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setEditCourseUserOverrides(prev => {
                                    const next = { ...prev };
                                    if (val === 'default') {
                                      delete next[student.id];
                                    } else {
                                      next[student.id] = val;
                                    }
                                    return next;
                                  });
                                }}
                                style={{
                                  padding: '4px 8px',
                                  borderRadius: '4px',
                                  border: '1px solid var(--card-border)',
                                  background: currentOverride === 'unlocked' ? 'rgba(16, 185, 129, 0.15)' : currentOverride === 'locked' ? 'rgba(239, 68, 68, 0.15)' : 'var(--input-bg)',
                                  color: currentOverride === 'unlocked' ? '#10b981' : currentOverride === 'locked' ? '#ef4444' : 'var(--foreground)',
                                  fontSize: '0.78rem',
                                  fontWeight: 700,
                                  outline: 'none',
                                  cursor: 'pointer'
                                }}
                              >
                                <option value="default">Default (Course Rules)</option>
                                <option value="unlocked">🔓 Unlocked (Grant Exception)</option>
                                <option value="locked">🔒 Locked</option>
                              </select>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '12px' }}>
                  <button
                    type="submit"
                    style={{
                      padding: '10px 16px',
                      borderRadius: 'var(--border-radius-sm)',
                      border: 'none',
                      background: 'var(--accent)',
                      color: 'var(--primary-button-text)',
                      fontWeight: 700,
                      fontSize: '0.85rem',
                      cursor: 'pointer'
                    }}
                  >
                    Save Changes
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditingCourseInfo(false)}
                    style={{
                      padding: '10px 16px',
                      borderRadius: 'var(--border-radius-sm)',
                      border: '1px solid var(--card-border)',
                      background: 'var(--card-bg)',
                      color: 'var(--foreground)',
                      fontWeight: 700,
                      fontSize: '0.85rem',
                      cursor: 'pointer'
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                  {renderThumbnail(selectedCourse.thumbnail_url, 52)}
                  <div>
                    <h3 style={{ fontSize: '1.4rem', fontWeight: 800 }}>{selectedCourse.title}</h3>
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '4px', maxWidth: '500px' }}>{selectedCourse.description}</p>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                  <button
                    onClick={() => setIsEditingCourseInfo(true)}
                    style={{
                      padding: '8px 14px',
                      borderRadius: 'var(--border-radius-sm)',
                      border: '1px solid var(--card-border)',
                      background: 'var(--card-bg)',
                      color: 'var(--foreground)',
                      fontWeight: 700,
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      transition: 'var(--transition-smooth)'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(212, 172, 144, 0.05)'}
                    onMouseLeave={(e) => e.currentTarget.style.background = 'var(--card-bg)'}
                  >
                    <Pencil size={14} />
                    Edit Info
                  </button>

                  <button
                    onClick={() => setActiveDeleteTarget({ type: 'course', id: selectedCourse.id, name: selectedCourse.title })}
                    style={{
                      padding: '8px 14px',
                      borderRadius: 'var(--border-radius-sm)',
                      border: '1px solid rgba(230, 70, 70, 0.3)',
                      background: 'rgba(230, 70, 70, 0.05)',
                      color: '#d32f2f',
                      fontWeight: 700,
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      transition: 'var(--transition-smooth)'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(230, 70, 70, 0.12)'}
                    onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(230, 70, 70, 0.05)'}
                  >
                    <Trash2 size={14} />
                    Delete Course
                  </button>

                  <button
                    onClick={() => setSelectedCourse(null)}
                    style={{
                      padding: '8px 14px',
                      borderRadius: 'var(--border-radius-sm)',
                      border: '1px solid var(--card-border)',
                      background: 'var(--card-bg)',
                      color: 'var(--foreground)',
                      fontWeight: 700,
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                      transition: 'var(--transition-smooth)'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(212, 172, 144, 0.05)'}
                    onMouseLeave={(e) => e.currentTarget.style.background = 'var(--card-bg)'}
                  >
                    Back to Directory
                  </button>
                </div>
              </div>
            )}
          </div>

          {loadingCourseContent ? (
            <div style={{ padding: '60px', textAlign: 'center', color: 'var(--text-muted)' }}>
              Loading chapters and lessons...
            </div>
          ) : (
            <div className="admin-course-editor-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px', alignItems: 'start' }}>
              
              {/* Left Column: Modules & Lessons Listing */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <h4 style={{ fontWeight: 800, fontSize: '1.1rem' }}>Chapters & Classes Checklist</h4>
                
                {selectedCourseModules.length === 0 ? (
                  <div className="glass" style={{ padding: '30px', borderRadius: 'var(--border-radius-md)', textAlign: 'center', color: 'var(--text-muted)' }}>
                    No chapters created yet. Add your first chapter on the right!
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    {selectedCourseModules.map((module, mIdx) => {
                      const moduleLessons = selectedCourseLessons.filter(l => l.module_id === module.id);
                      return (
                        <div key={module.id} className="glass" style={{ padding: '16px', borderRadius: 'var(--border-radius-md)', border: '1px solid var(--card-border)' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(212,172,144,0.08)', paddingBottom: '10px', marginBottom: '10px', width: '100%' }}>
                            {editingModuleId === module.id ? (
                              <form onSubmit={(e) => handleUpdateModule(e, module.id)} style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1 }}>
                                <input
                                  type="text"
                                  value={editingModuleTitle}
                                  onChange={(e) => setEditingModuleTitle(e.target.value)}
                                  required
                                  style={{
                                    padding: '4px 8px',
                                    borderRadius: 'var(--border-radius-sm)',
                                    border: '1px solid var(--card-border)',
                                    background: 'var(--input-bg)',
                                    color: 'var(--foreground)',
                                    fontSize: '0.85rem',
                                    outline: 'none',
                                    flex: 1
                                  }}
                                />
                                <button type="submit" style={{ background: 'none', border: 'none', color: 'var(--accent-text)', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                                  <Check size={16} />
                                </button>
                                <button type="button" onClick={() => setEditingModuleId(null)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                                  <X size={16} />
                                </button>
                              </form>
                            ) : (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', justifyContent: 'space-between', width: '100%' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                  <span style={{ fontWeight: 800, fontSize: '0.95rem' }}>
                                    Chapter {mIdx + 1}: {module.title}
                                  </span>
                                  
                                  <button
                                    onClick={() => { setEditingModuleId(module.id); setEditingModuleTitle(module.title); }}
                                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', opacity: 0.7, padding: 0 }}
                                    title="Rename Chapter"
                                  >
                                    <Pencil size={12} />
                                  </button>

                                  <button
                                    onClick={() => setActiveDeleteTarget({ type: 'module', id: module.id, name: module.title })}
                                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', opacity: 0.7, padding: 0 }}
                                    title="Delete Chapter"
                                  >
                                    <Trash2 size={12} style={{ color: 'rgba(230,70,70,0.6)' }} />
                                  </button>
                                </div>

                                <span style={{ fontSize: '0.75rem', background: 'rgba(212, 172, 144, 0.1)', color: 'var(--accent-text)', padding: '2px 8px', borderRadius: '10px', fontWeight: 700 }}>
                                  {moduleLessons.length} Classes
                                </span>
                              </div>
                            )}
                          </div>
 
                          {/* Lessons inside this module */}
                          {moduleLessons.length === 0 ? (
                            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontStyle: 'italic', padding: '6px 0' }}>
                              No classes in this chapter yet.
                            </div>
                          ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingLeft: '8px' }}>
                              {moduleLessons.map((lesson, lIdx) => (
                                <div key={lesson.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem', padding: '6px 0', borderBottom: '1px dashed rgba(255,255,255,0.03)' }}>
                                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                                    <span style={{ fontWeight: 600 }}>{lesson.title}</span>
                                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                      YouTube ID: {lesson.video_url}
                                      {lesson.end_time ? ` | Clip: ${formatSecondsToTime(lesson.start_time)} - ${formatSecondsToTime(lesson.end_time)}` : ''}
                                    </span>
                                  </div>
                                  
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{formatLessonDuration(lesson.duration)}</span>
                                    
                                    <button
                                      onClick={() => openEditLessonForm(module.id, lesson)}
                                      style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', opacity: 0.6, padding: 0 }}
                                      title="Edit Class"
                                    >
                                      <Pencil size={12} />
                                    </button>

                                    <button
                                      onClick={() => setActiveDeleteTarget({ type: 'lesson', id: lesson.id, name: lesson.title })}
                                      style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', opacity: 0.6, padding: 0 }}
                                      title="Delete Class"
                                    >
                                      <Trash2 size={12} style={{ color: 'rgba(230,70,70,0.6)' }} />
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Toggle Add Lesson Form Button */}
                          <div style={{ marginTop: '12px', display: 'flex', justifyContent: 'flex-end' }}>
                            <button
                              onClick={() => openAddLessonForm(module.id)}
                              style={{
                                padding: '6px 12px',
                                borderRadius: 'var(--border-radius-sm)',
                                border: 'none',
                                background: 'rgba(212, 172, 144, 0.08)',
                                color: 'var(--foreground)',
                                fontWeight: 700,
                                fontSize: '0.75rem',
                                cursor: 'pointer',
                                transition: 'var(--transition-smooth)'
                              }}
                              onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(212, 172, 144, 0.15)'}
                              onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(212, 172, 144, 0.08)'}
                            >
                              {activeModuleIdForNewLesson === module.id && !editingLesson ? 'Cancel' : '+ Add Class'}
                            </button>
                          </div>

                          {/* Add/Edit Lesson Inline Form */}
                          {activeModuleIdForNewLesson === module.id && (
                            <form 
                              onSubmit={(e) => editingLesson ? handleUpdateLesson(e, editingLesson.id) : handleCreateLesson(e, module.id)}
                              style={{
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '10px',
                                marginTop: '12px',
                                padding: '12px',
                                background: 'rgba(255,255,255,0.02)',
                                borderRadius: 'var(--border-radius-sm)',
                                border: '1px solid var(--card-border)'
                              }}
                            >
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <label style={{ fontSize: '0.75rem', fontWeight: 600 }}>Class Title</label>
                                <input
                                  type="text"
                                  placeholder="e.g. Diaphragmatic Warmups"
                                  value={newLessonTitle}
                                  onChange={(e) => setNewLessonTitle(e.target.value)}
                                  required
                                  style={{
                                    padding: '8px',
                                    borderRadius: 'var(--border-radius-sm)',
                                    border: '1px solid var(--card-border)',
                                    background: 'var(--input-bg)',
                                    color: 'var(--foreground)',
                                    fontSize: '0.8rem',
                                    outline: 'none'
                                  }}
                                />
                              </div>

                              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <label style={{ fontSize: '0.75rem', fontWeight: 600 }}>Class Description (Optional)</label>
                                <textarea
                                  placeholder="Briefly describe what is covered in this class."
                                  value={newLessonDesc}
                                  onChange={(e) => setNewLessonDesc(e.target.value)}
                                  rows={2}
                                  style={{
                                    padding: '8px',
                                    borderRadius: 'var(--border-radius-sm)',
                                    border: '1px solid var(--card-border)',
                                    background: 'var(--input-bg)',
                                    color: 'var(--foreground)',
                                    fontSize: '0.8rem',
                                    outline: 'none',
                                    resize: 'vertical',
                                    fontFamily: 'inherit'
                                  }}
                                />
                              </div>

                              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <label style={{ fontSize: '0.75rem', fontWeight: 600 }}>YouTube Video URL</label>
                                <input
                                  type="text"
                                  placeholder="Paste YouTube Link or Video ID"
                                  value={newLessonUrl}
                                  onChange={(e) => {
                                    setNewLessonUrl(e.target.value);
                                    autoDetectYouTubeDuration(e.target.value);
                                  }}
                                  required
                                  style={{
                                    padding: '8px',
                                    borderRadius: 'var(--border-radius-sm)',
                                    border: '1px solid var(--card-border)',
                                    background: 'var(--input-bg)',
                                    color: 'var(--foreground)',
                                    fontSize: '0.8rem',
                                    outline: 'none'
                                  }}
                                />
                              </div>

                              {/* Video Length Mode & Split Toggle Button */}
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '4px', marginBottom: '2px' }}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextMode = !isClipMode;
                                    setIsClipMode(nextMode);
                                    if (!nextMode) {
                                      setNewLessonStartTime('');
                                      setNewLessonEndTime('');
                                    } else if (!newLessonStartTime) {
                                      setNewLessonStartTime('00:00:00');
                                    }
                                  }}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                    padding: '6px 12px',
                                    borderRadius: 'var(--border-radius-sm)',
                                    border: isClipMode ? '1px solid var(--accent)' : '1px solid var(--card-border)',
                                    background: isClipMode ? 'rgba(212, 172, 144, 0.15)' : 'var(--input-bg)',
                                    color: isClipMode ? 'var(--accent-text)' : 'var(--text-muted)',
                                    fontSize: '0.78rem',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    transition: 'var(--transition-smooth)'
                                  }}
                                >
                                  <Clock size={13} />
                                  {isClipMode ? 'Split Mode Active (Custom Time Slot)' : '+ Split Video into Custom Time Slot'}
                                </button>

                                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--accent-text)', background: 'rgba(212, 172, 144, 0.08)', padding: '4px 10px', borderRadius: '12px' }}>
                                  {isClipMode 
                                    ? `Clip Duration: ${formatLessonDuration(parseInt(newLessonDuration || '0') * 60)}` 
                                    : `Duration: ${formatLessonDuration(parseInt(newLessonDuration || '0') * 60)} (Auto-Detected)`}
                                </div>
                              </div>

                              {/* Custom Time Slot Picker Dialog / Inputs (Shown only in Clip Mode) */}
                              {isClipMode && (
                                <div style={{
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '10px',
                                  padding: '12px',
                                  background: 'rgba(0, 0, 0, 0.15)',
                                  borderRadius: 'var(--border-radius-sm)',
                                  border: '1px solid var(--card-border)'
                                }}>
                                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--foreground)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <span>Select Time Slot (Start & End):</span>
                                    {(detectedVideoDurationSec > 0 || parseInt(newLessonDuration || '0') > 0) && (
                                      <span style={{ fontSize: '0.72rem', color: 'var(--accent-text)', fontWeight: 600 }}>
                                        Total Video Length: {formatSecondsToTime(detectedVideoDurationSec > 0 ? detectedVideoDurationSec : parseInt(newLessonDuration || '0') * 60)}
                                      </span>
                                    )}
                                  </div>
                                  
                                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                                    {/* Start Time Picker */}
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                      <label style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)' }}>Start Time (HH:MM:SS)</label>
                                      <div style={{ display: 'flex', gap: '4px' }}>
                                        <select
                                          value={(parseTimeToSeconds(newLessonStartTime) / 3600 | 0).toString().padStart(2, '0')}
                                          onChange={(e) => {
                                            const h = parseInt(e.target.value, 10);
                                            const sec = parseTimeToSeconds(newLessonStartTime);
                                            const m = Math.floor((sec % 3600) / 60);
                                            const s = sec % 60;
                                            const newSec = h * 3600 + m * 60 + s;
                                            const formatted = formatSecondsToTime(newSec);
                                            setNewLessonStartTime(formatted);
                                            updateAutoDuration(formatted, newLessonEndTime);
                                          }}
                                          style={{ padding: '6px', borderRadius: '4px', border: '1px solid var(--card-border)', background: 'var(--input-bg)', color: 'var(--foreground)', fontSize: '0.8rem' }}
                                        >
                                          {Array.from({ length: 13 }).map((_, i) => (
                                            <option key={i} value={i.toString().padStart(2, '0')}>{i.toString().padStart(2, '0')}h</option>
                                          ))}
                                        </select>
                                        <span style={{ alignSelf: 'center', fontWeight: 700 }}>:</span>
                                        <select
                                          value={(Math.floor((parseTimeToSeconds(newLessonStartTime) % 3600) / 60)).toString().padStart(2, '0')}
                                          onChange={(e) => {
                                            const m = parseInt(e.target.value, 10);
                                            const sec = parseTimeToSeconds(newLessonStartTime);
                                            const h = Math.floor(sec / 3600);
                                            const s = sec % 60;
                                            const newSec = h * 3600 + m * 60 + s;
                                            const formatted = formatSecondsToTime(newSec);
                                            setNewLessonStartTime(formatted);
                                            updateAutoDuration(formatted, newLessonEndTime);
                                          }}
                                          style={{ padding: '6px', borderRadius: '4px', border: '1px solid var(--card-border)', background: 'var(--input-bg)', color: 'var(--foreground)', fontSize: '0.8rem' }}
                                        >
                                          {Array.from({ length: 60 }).map((_, i) => (
                                            <option key={i} value={i.toString().padStart(2, '0')}>{i.toString().padStart(2, '0')}m</option>
                                          ))}
                                        </select>
                                        <span style={{ alignSelf: 'center', fontWeight: 700 }}>:</span>
                                        <select
                                          value={(parseTimeToSeconds(newLessonStartTime) % 60).toString().padStart(2, '0')}
                                          onChange={(e) => {
                                            const s = parseInt(e.target.value, 10);
                                            const sec = parseTimeToSeconds(newLessonStartTime);
                                            const h = Math.floor(sec / 3600);
                                            const m = Math.floor((sec % 3600) / 60);
                                            const newSec = h * 3600 + m * 60 + s;
                                            const formatted = formatSecondsToTime(newSec);
                                            setNewLessonStartTime(formatted);
                                            updateAutoDuration(formatted, newLessonEndTime);
                                          }}
                                          style={{ padding: '6px', borderRadius: '4px', border: '1px solid var(--card-border)', background: 'var(--input-bg)', color: 'var(--foreground)', fontSize: '0.8rem' }}
                                        >
                                          {Array.from({ length: 60 }).map((_, i) => (
                                            <option key={i} value={i.toString().padStart(2, '0')}>{i.toString().padStart(2, '0')}s</option>
                                          ))}
                                        </select>
                                      </div>
                                    </div>

                                    {/* End Time Picker */}
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                      <label style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)' }}>End Time (HH:MM:SS)</label>
                                      <div style={{ display: 'flex', gap: '4px' }}>
                                        <select
                                          value={(parseTimeToSeconds(newLessonEndTime) / 3600 | 0).toString().padStart(2, '0')}
                                          onChange={(e) => {
                                            const h = parseInt(e.target.value, 10);
                                            const sec = parseTimeToSeconds(newLessonEndTime);
                                            const m = Math.floor((sec % 3600) / 60);
                                            const s = sec % 60;
                                            const newSec = h * 3600 + m * 60 + s;
                                            const formatted = formatSecondsToTime(newSec);
                                            setNewLessonEndTime(formatted);
                                            updateAutoDuration(newLessonStartTime, formatted);
                                          }}
                                          style={{ padding: '6px', borderRadius: '4px', border: '1px solid var(--card-border)', background: 'var(--input-bg)', color: 'var(--foreground)', fontSize: '0.8rem' }}
                                        >
                                          {Array.from({ length: 13 }).map((_, i) => (
                                            <option key={i} value={i.toString().padStart(2, '0')}>{i.toString().padStart(2, '0')}h</option>
                                          ))}
                                        </select>
                                        <span style={{ alignSelf: 'center', fontWeight: 700 }}>:</span>
                                        <select
                                          value={(Math.floor((parseTimeToSeconds(newLessonEndTime) % 3600) / 60)).toString().padStart(2, '0')}
                                          onChange={(e) => {
                                            const m = parseInt(e.target.value, 10);
                                            const sec = parseTimeToSeconds(newLessonEndTime);
                                            const h = Math.floor(sec / 3600);
                                            const s = sec % 60;
                                            const newSec = h * 3600 + m * 60 + s;
                                            const formatted = formatSecondsToTime(newSec);
                                            setNewLessonEndTime(formatted);
                                            updateAutoDuration(newLessonStartTime, formatted);
                                          }}
                                          style={{ padding: '6px', borderRadius: '4px', border: '1px solid var(--card-border)', background: 'var(--input-bg)', color: 'var(--foreground)', fontSize: '0.8rem' }}
                                        >
                                          {Array.from({ length: 60 }).map((_, i) => (
                                            <option key={i} value={i.toString().padStart(2, '0')}>{i.toString().padStart(2, '0')}m</option>
                                          ))}
                                        </select>
                                        <span style={{ alignSelf: 'center', fontWeight: 700 }}>:</span>
                                        <select
                                          value={(parseTimeToSeconds(newLessonEndTime) % 60).toString().padStart(2, '0')}
                                          onChange={(e) => {
                                            const s = parseInt(e.target.value, 10);
                                            const sec = parseTimeToSeconds(newLessonEndTime);
                                            const h = Math.floor(sec / 3600);
                                            const m = Math.floor((sec % 3600) / 60);
                                            const newSec = h * 3600 + m * 60 + s;
                                            const formatted = formatSecondsToTime(newSec);
                                            setNewLessonEndTime(formatted);
                                            updateAutoDuration(newLessonStartTime, formatted);
                                          }}
                                          style={{ padding: '6px', borderRadius: '4px', border: '1px solid var(--card-border)', background: 'var(--input-bg)', color: 'var(--foreground)', fontSize: '0.8rem' }}
                                        >
                                          {Array.from({ length: 60 }).map((_, i) => (
                                            <option key={i} value={i.toString().padStart(2, '0')}>{i.toString().padStart(2, '0')}s</option>
                                          ))}
                                        </select>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Quick Presets Bar */}
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px' }}>
                                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 }}>Quick End Presets:</span>
                                    {['+15m', '+30m', '+45m', '+1h'].map(preset => (
                                      <button
                                        key={preset}
                                        type="button"
                                        onClick={() => {
                                          const startSec = parseTimeToSeconds(newLessonStartTime);
                                          let addSec = 15 * 60;
                                          if (preset === '+30m') addSec = 30 * 60;
                                          if (preset === '+45m') addSec = 45 * 60;
                                          if (preset === '+1h') addSec = 60 * 60;
                                          const newEndSec = startSec + addSec;
                                          const formattedEnd = formatSecondsToTime(newEndSec);
                                          setNewLessonEndTime(formattedEnd);
                                          updateAutoDuration(newLessonStartTime, formattedEnd);
                                        }}
                                        style={{
                                          padding: '2px 8px',
                                          borderRadius: '4px',
                                          border: '1px solid var(--card-border)',
                                          background: 'rgba(255,255,255,0.05)',
                                          color: 'var(--foreground)',
                                          fontSize: '0.7rem',
                                          cursor: 'pointer',
                                          fontWeight: 600
                                        }}
                                      >
                                        {preset}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}

                               {lessonFormError && (
                                 <div style={{
                                   display: 'flex',
                                   alignItems: 'center',
                                   gap: '8px',
                                   padding: '10px 14px',
                                   borderRadius: 'var(--border-radius-sm)',
                                   background: 'rgba(239, 68, 68, 0.12)',
                                   border: '1px solid rgba(239, 68, 68, 0.4)',
                                   color: '#ef4444',
                                   fontSize: '0.8rem',
                                   fontWeight: 600,
                                   marginTop: '6px'
                                 }}>
                                   <AlertTriangle size={16} />
                                   <span>{lessonFormError}</span>
                                 </div>
                               )}

                               <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                                <button
                                  type="submit"
                                  style={{
                                    padding: '8px 12px',
                                    borderRadius: 'var(--border-radius-sm)',
                                    border: 'none',
                                    background: 'var(--accent)',
                                    color: 'var(--primary-button-text)',
                                    fontWeight: 700,
                                    fontSize: '0.78rem',
                                    cursor: 'pointer'
                                  }}
                                >
                                  {editingLesson ? 'Save Changes' : 'Upload Class'}
                                </button>
                                <button
                                  type="button"
                                  onClick={resetLessonForm}
                                  style={{
                                    padding: '8px 12px',
                                    borderRadius: 'var(--border-radius-sm)',
                                    border: '1px solid var(--card-border)',
                                    background: 'var(--card-bg)',
                                    color: 'var(--foreground)',
                                    fontWeight: 700,
                                    fontSize: '0.78rem',
                                    cursor: 'pointer'
                                  }}
                                >
                                  Cancel
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Right Column: Module Creation Panel */}
              <div className="glass" style={{ padding: '24px', borderRadius: 'var(--border-radius-md)', border: '1px solid var(--card-border)', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <h4 style={{ fontWeight: 800, fontSize: '1.1rem', borderBottom: '1px solid var(--card-border)', paddingBottom: '10px' }}>
                  Create New Chapter (Module)
                </h4>
                <form onSubmit={handleCreateModule} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>Chapter Name</label>
                    <input
                      type="text"
                      placeholder="e.g. Volume & Vocal Projection"
                      value={newModuleTitle}
                      onChange={(e) => setNewModuleTitle(e.target.value)}
                      required
                      style={{
                        padding: '10px',
                        borderRadius: 'var(--border-radius-sm)',
                        border: '1px solid var(--card-border)',
                        background: 'var(--input-bg)',
                        color: 'var(--foreground)',
                        fontSize: '0.88rem',
                        outline: 'none'
                      }}
                    />
                  </div>
                  <button
                    type="submit"
                    style={{
                      padding: '10px 16px',
                      borderRadius: 'var(--border-radius-sm)',
                      border: 'none',
                      background: 'var(--accent)',
                      color: 'var(--primary-button-text)',
                      fontWeight: 700,
                      fontSize: '0.85rem',
                      cursor: 'pointer',
                      alignSelf: 'flex-start'
                    }}
                  >
                    Add Chapter
                  </button>
                </form>
              </div>

            </div>
          )}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '32px' }} className="animate-fade-in">
          {/* Course Creator Form */}
          <div className="glass" style={{ padding: '32px', borderRadius: 'var(--border-radius-lg)', border: '1px solid var(--card-border)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '20px' }}>
              <Plus size={22} style={{ color: 'var(--accent-text)' }} />
              <h3 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Create a New Video Course</h3>
            </div>

            {formSuccess && (
              <div style={{ padding: '12px 16px', background: 'rgba(212, 172, 144, 0.1)', border: '1px solid var(--accent)', color: 'var(--accent-text)', borderRadius: 'var(--border-radius-sm)', fontSize: '0.9rem', marginBottom: '20px', fontWeight: 600 }}>
                Course has been successfully created!
              </div>
            )}

            <form onSubmit={handleCreateCourse} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>Course Title</label>
                <input 
                  type="text" 
                  placeholder="e.g. Broadcast Quality Voice Acting Techniques"
                  value={newCourseTitle}
                  onChange={(e) => setNewCourseTitle(e.target.value)}
                  required
                  style={{
                    width: '100%',
                    padding: '12px',
                    borderRadius: 'var(--border-radius-sm)',
                    border: '1px solid var(--card-border)',
                    background: 'var(--input-bg)',
                    color: 'var(--foreground)',
                    outline: 'none',
                    fontSize: '0.95rem'
                  }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>Description</label>
                <textarea 
                  placeholder="Provide a description of the course content, lessons, modules, and target outcomes."
                  rows={4}
                  value={newCourseDesc}
                  onChange={(e) => setNewCourseDesc(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '12px',
                    borderRadius: 'var(--border-radius-sm)',
                    border: '1px solid var(--card-border)',
                    background: 'var(--input-bg)',
                    color: 'var(--foreground)',
                    outline: 'none',
                    fontSize: '0.95rem',
                    resize: 'vertical'
                  }}
                />
              </div>

              <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: '1 1 300px' }}>
                  <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>Thumbnail Image URL</label>
                  <input 
                    type="text" 
                    placeholder="e.g. https://images.unsplash.com/photo-1478737270239-2f02b77fc618?w=200"
                    value={newCourseThumb}
                    onChange={(e) => setNewCourseThumb(e.target.value)}
                    required
                    style={{
                      width: '100%',
                      padding: '12px',
                      borderRadius: 'var(--border-radius-sm)',
                      border: '1px solid var(--card-border)',
                      background: 'var(--input-bg)',
                      color: 'var(--foreground)',
                      outline: 'none',
                      fontSize: '0.95rem'
                    }}
                  />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: '0 0 160px' }}>
                  <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>Display Rank / Order</label>
                  <input 
                    type="number" 
                    min="1"
                    placeholder="1"
                    value={newCourseSortOrder}
                    onChange={(e) => setNewCourseSortOrder(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '12px',
                      borderRadius: 'var(--border-radius-sm)',
                      border: '1px solid var(--card-border)',
                      background: 'var(--input-bg)',
                      color: 'var(--foreground)',
                      outline: 'none',
                      fontSize: '0.95rem'
                    }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <label style={{ fontSize: '0.85rem', fontWeight: 600 }}>Assigned Departments</label>
                {availableDepts.length === 0 ? (
                  <div style={{ padding: '10px 14px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid #ef4444', color: '#ef4444', borderRadius: 'var(--border-radius-sm)', fontSize: '0.85rem', fontWeight: 600 }}>
                    ⚠️ Your admin account is not assigned to any department. Contact a Super Admin to assign your department before creating courses.
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', marginTop: '4px' }}>
                    {availableDepts.map(dept => (
                      <label key={dept} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', cursor: 'pointer', fontWeight: 500 }}>
                        <input
                          type="checkbox"
                          checked={newCourseDepts.includes(dept)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setNewCourseDepts(prev => [...prev, dept]);
                            } else {
                              setNewCourseDepts(prev => prev.filter(d => d !== dept));
                            }
                          }}
                          style={{ cursor: 'pointer' }}
                        />
                        {dept}
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <button 
                type="submit" 
                disabled={!isSuperAdmin && availableDepts.length === 0}
                style={{
                  alignSelf: 'flex-start',
                  padding: '12px 24px',
                  borderRadius: 'var(--border-radius-sm)',
                  border: 'none',
                  background: (!isSuperAdmin && availableDepts.length === 0) ? 'var(--card-border)' : 'var(--accent)',
                  color: 'var(--primary-button-text)',
                  fontWeight: 700,
                  fontSize: '0.95rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  cursor: (!isSuperAdmin && availableDepts.length === 0) ? 'not-allowed' : 'pointer',
                  boxShadow: '0 4px 12px var(--accent-faint)'
                }}
              >
                <Plus size={16} />
                Add Course to Directory
              </button>
            </form>
          </div>

          {/* Existing Courses List */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <BookOpen size={20} style={{ color: 'var(--accent-text)' }} />
                <h3 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Currently Managed Courses ({visibleCourses.length})</h3>
              </div>

              {/* Department Filter Tabs */}
              <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '4px', maxWidth: '100%' }}>
                {DEPARTMENTS_WITH_ALL.map(dept => {
                  const isSelected = adminCourseDeptFilter === dept;
                  return (
                    <button
                      key={dept}
                      type="button"
                      onClick={() => setAdminCourseDeptFilter(dept)}
                      style={{
                        padding: '5px 12px',
                        borderRadius: '99px',
                        fontSize: '0.78rem',
                        fontWeight: isSelected ? 700 : 500,
                        border: isSelected ? '1px solid var(--accent)' : '1px solid var(--card-border)',
                        background: isSelected ? 'var(--accent-faint)' : 'var(--card-bg)',
                        color: isSelected ? 'var(--accent-text)' : 'var(--text-muted)',
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      {dept === 'All' ? 'All Depts' : dept}
                    </button>
                  );
                })}
              </div>
            </div>
            
            {visibleCourses.filter(c => adminCourseDeptFilter === 'All' || (Array.isArray(c.departments) && c.departments.includes(adminCourseDeptFilter))).length === 0 ? (
              <div className="glass" style={{ padding: '36px', borderRadius: 'var(--border-radius-md)', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                {adminDepts.length === 0 && !isSuperAdmin
                  ? "No courses accessible. Your admin account is not assigned to any department. Contact a Super Admin to assign your department."
                  : `No courses currently available under "${adminCourseDeptFilter}".`}
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '20px' }}>
                {visibleCourses
                  .filter(c => adminCourseDeptFilter === 'All' || (Array.isArray(c.departments) && c.departments.includes(adminCourseDeptFilter)))
                  .map(course => {
                  const parsed = parseCourseDepartments(course);
                  const courseDept = parsed.departments[0] || 'Unassigned';
                  const sameDeptList = getSortedCourses(visibleCourses).filter(c => (parseCourseDepartments(c).departments[0] || 'Unassigned') === courseDept);
                  const deptIndex = sameDeptList.findIndex(c => c.id === course.id);
                  const displayRank = deptIndex !== -1 ? (deptIndex + 1) : 1;
                  return (
                    <div key={course.id} className="glass" style={{ padding: '20px', borderRadius: 'var(--border-radius-md)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '16px' }}>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                          <div>{renderThumbnail(course.thumbnail_url, 40)}</div>
                          
                          {/* Re-ordering Controls & Rank Badge */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <span style={{ fontSize: '0.7rem', fontWeight: 800, color: 'var(--accent-text)', background: 'var(--accent-faint)', padding: '3px 8px', borderRadius: '99px', border: '1px solid var(--card-border)' }}>
                              Rank #{displayRank}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleMoveCourseOrder(course, 'up')}
                              style={{ padding: '3px 7px', borderRadius: '4px', border: '1px solid var(--card-border)', background: 'var(--card-bg)', color: 'var(--foreground)', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 800 }}
                              title="Move Up in Rank"
                            >
                              ▲
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveCourseOrder(course, 'down')}
                              style={{ padding: '3px 7px', borderRadius: '4px', border: '1px solid var(--card-border)', background: 'var(--card-bg)', color: 'var(--foreground)', cursor: 'pointer', fontSize: '0.75rem', fontWeight: 800 }}
                              title="Move Down in Rank"
                            >
                              ▼
                            </button>
                          </div>
                        </div>
                        <h4 style={{ fontWeight: 700, fontSize: '1.1rem' }}>{course.title}</h4>
                        <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginTop: '4px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{course.description}</p>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '12px' }}>
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Created at: {new Date(course.created_at).toLocaleDateString()}</span>
                        <button
                          onClick={() => handleSelectCourse(course)}
                          style={{
                            padding: '10px',
                            borderRadius: 'var(--border-radius-sm)',
                            border: '1px solid var(--card-border)',
                            background: 'rgba(212, 172, 144, 0.05)',
                            color: 'var(--accent-text)',
                            fontWeight: 700,
                            fontSize: '0.8rem',
                            cursor: 'pointer',
                            transition: 'var(--transition-smooth)',
                            textAlign: 'center'
                          }}
                          onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(212, 172, 144, 0.12)'}
                          onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(212, 172, 144, 0.05)'}
                        >
                          Manage Course Content & Lessons &rarr;
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
      </div>

      {/* Deletion Confirmation Modal */}
      {activeDeleteTarget && (
        <div 
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.7)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px',
            animation: 'fadeIn 0.2s ease-out'
          }}
          onClick={() => setActiveDeleteTarget(null)}
        >
          <style>{`
            @keyframes fadeIn {
              from { opacity: 0; }
              to { opacity: 1; }
            }
            @keyframes scaleUp {
              from { transform: scale(0.95); opacity: 0; }
              to { transform: scale(1); opacity: 1; }
            }
          `}</style>
          <div 
            style={{
              background: 'var(--card-bg)',
              border: '1px solid var(--card-border)',
              borderRadius: 'var(--border-radius-lg)',
              padding: '32px',
              maxWidth: '440px',
              width: '100%',
              boxShadow: '0 20px 40px rgba(0, 0, 0, 0.4)',
              display: 'flex',
              flexDirection: 'column',
              gap: '20px',
              animation: 'scaleUp 0.25s cubic-bezier(0.34, 1.56, 0.64, 1)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div 
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '50%',
                  background: 'rgba(230, 70, 70, 0.1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#e53935'
                }}
              >
                <Trash2 size={20} />
              </div>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 800 }}>
                Delete {activeDeleteTarget.type === 'course' ? 'Course' : activeDeleteTarget.type === 'module' ? 'Chapter' : 'Class'}?
              </h3>
            </div>

            <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Are you sure you want to permanently delete <strong style={{ color: 'var(--foreground)' }}>"{activeDeleteTarget.name}"</strong>? 
              {activeDeleteTarget.type === 'course' && " This will delete all chapters and classes inside this course."}
              {activeDeleteTarget.type === 'module' && " This will delete all classes inside this chapter."}
              {" This action cannot be undone."}
            </p>

            <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
              <button
                onClick={async () => {
                  const { type, id } = activeDeleteTarget;
                  if (type === 'course') {
                    await handleDeleteCourse();
                  } else if (type === 'module') {
                    await handleDeleteModule(id);
                  } else if (type === 'lesson') {
                    await handleDeleteLesson(id);
                  }
                  setActiveDeleteTarget(null);
                }}
                style={{
                  flex: 1,
                  padding: '12px',
                  borderRadius: 'var(--border-radius-sm)',
                  border: 'none',
                  background: '#e53935',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  cursor: 'pointer',
                  transition: 'var(--transition-smooth)'
                }}
                onMouseEnter={(e) => e.currentTarget.style.background = '#d32f2f'}
                onMouseLeave={(e) => e.currentTarget.style.background = '#e53935'}
              >
                Yes, Delete
              </button>
              <button
                onClick={() => setActiveDeleteTarget(null)}
                style={{
                  flex: 1,
                  padding: '12px',
                  borderRadius: 'var(--border-radius-sm)',
                  border: '1px solid var(--card-border)',
                  background: 'var(--card-bg)',
                  color: 'var(--foreground)',
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  cursor: 'pointer',
                  transition: 'var(--transition-smooth)'
                }}
                onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.03)'}
                onMouseLeave={(e) => e.currentTarget.style.background = 'var(--card-bg)'}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Superadmin User Action Confirmation Modal */}
      {actionModal && (
        <div 
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px',
            animation: 'fadeIn 0.2s ease-out'
          }}
          onClick={() => {
            if (!actionLoading) {
              setActionModal(null);
              setActionError(null);
              setInputVal('');
            }
          }}
        >
          <div 
            style={{
              background: 'var(--card-bg)',
              border: '1px solid var(--card-border)',
              borderRadius: 'var(--border-radius-lg)',
              padding: '32px',
              maxWidth: '440px',
              width: '100%',
              boxShadow: '0 20px 40px rgba(0, 0, 0, 0.4)',
              display: 'flex',
              flexDirection: 'column',
              gap: '20px',
              animation: 'scaleUp 0.25s cubic-bezier(0.34, 1.56, 0.64, 1)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div 
                style={{
                  width: '40px',
                  height: '40px',
                  borderRadius: '50%',
                  background: actionModal.type === 'delete' ? 'rgba(230, 70, 70, 0.1)' : 'rgba(212, 172, 144, 0.1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: actionModal.type === 'delete' ? '#ef4444' : 'var(--accent-text)'
                }}
              >
                {actionModal.type === 'delete' ? (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18m-2 0v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6m3 0V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
                ) : actionModal.type === 'password' ? (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"/></svg>
                ) : (
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7m-1.5-8.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4Z"/></svg>
                )}
              </div>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 800 }}>
                {actionModal.type === 'delete' && 'Confirm User Deletion'}
                {actionModal.type === 'password' && 'Reset User Password'}
                {actionModal.type === 'role' && 'Confirm Role Change'}
              </h3>
            </div>

            {actionError && (
              <div style={{
                color: '#ef4444',
                fontSize: '0.85rem',
                fontWeight: 600,
                background: 'rgba(239, 68, 68, 0.05)',
                border: '1px solid rgba(239, 68, 68, 0.15)',
                padding: '12px',
                borderRadius: 'var(--border-radius-sm)'
              }}>
                {actionError}
              </div>
            )}

            {actionModal.type === 'delete' && (
              <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                Are you sure you want to permanently delete <strong style={{ color: 'var(--foreground)' }}>"{actionModal.profile.full_name}"</strong>? This will remove all their course progress, metrics logs, and login credentials. This action cannot be undone.
              </p>
            )}

            {actionModal.type === 'password' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                  Enter the new password for <strong style={{ color: 'var(--foreground)' }}>"{actionModal.profile.full_name}"</strong>:
                </p>
                <input
                  type="password"
                  placeholder="Minimum 6 characters"
                  value={inputVal}
                  onChange={(e) => setInputVal(e.target.value)}
                  disabled={actionLoading}
                  style={{
                    padding: '10px 14px',
                    borderRadius: 'var(--border-radius-sm)',
                    border: '1px solid var(--card-border)',
                    background: 'var(--input-bg)',
                    color: 'var(--foreground)',
                    fontWeight: 600,
                    fontSize: '0.9rem',
                    outline: 'none',
                    width: '100%'
                  }}
                  autoFocus
                />
              </div>
            )}

            {actionModal.type === 'role' && (
              <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                Are you sure you want to change <strong style={{ color: 'var(--foreground)' }}>"{actionModal.profile.full_name}"</strong>'s permissions to <strong style={{ color: 'var(--accent-text)' }}>{actionModal.newRole === 'super_admin' ? 'Super Admin' : actionModal.newRole === 'admin' ? 'Content Admin' : 'User / Student'}</strong>?
              </p>
            )}

            <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
              <button
                onClick={executeUserAction}
                disabled={actionLoading}
                style={{
                  flex: 1,
                  padding: '12px',
                  borderRadius: 'var(--border-radius-sm)',
                  border: 'none',
                  background: actionModal.type === 'delete' ? '#ef4444' : 'var(--accent)',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  cursor: actionLoading ? 'not-allowed' : 'pointer',
                  transition: 'var(--transition-smooth)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}
              >
                {actionLoading ? 'Processing...' : actionModal.type === 'delete' ? 'Delete Account' : 'Confirm'}
              </button>
              <button
                onClick={() => {
                  if (!actionLoading) {
                    setActionModal(null);
                    setActionError(null);
                    setInputVal('');
                  }
                }}
                disabled={actionLoading}
                style={{
                  flex: 1,
                  padding: '12px',
                  borderRadius: 'var(--border-radius-sm)',
                  border: '1px solid var(--card-border)',
                  background: 'var(--card-bg)',
                  color: 'var(--foreground)',
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  cursor: actionLoading ? 'not-allowed' : 'pointer',
                  transition: 'var(--transition-smooth)'
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      {/* No Department Course Creation Confirmation Modal */}
      {showNoDeptConfirmModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0, 0, 0, 0.7)',
          backdropFilter: 'blur(4px)',
          zIndex: 9999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px'
        }}>
          <div className="glass" style={{
            maxWidth: '460px',
            width: '100%',
            padding: '28px',
            borderRadius: 'var(--border-radius-md)',
            border: '1px solid var(--card-border)',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
            boxShadow: '0 20px 40px rgba(0,0,0,0.5)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <AlertTriangle size={24} color="var(--accent)" />
              <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Publish Course Without Department?</h3>
            </div>
            
            <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
              You have not selected any department for <strong style={{ color: 'var(--foreground)' }}>"{pendingCoursePayload?.title}"</strong>. 
              Uploading a course without a department will make it <strong style={{ color: '#ef4444' }}>HIDDEN from all regular department users</strong> and visible only to Super Admins until assigned to a department.
            </p>

            <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
              <button
                onClick={async () => {
                  const payload = pendingCoursePayload;
                  setPendingCoursePayload(null);
                  setShowNoDeptConfirmModal(false);
                  if (payload) {
                    await executeCourseSave(payload);
                  }
                }}
                style={{
                  flex: 1,
                  padding: '12px',
                  borderRadius: 'var(--border-radius-sm)',
                  border: 'none',
                  background: 'var(--accent)',
                  color: 'var(--primary-button-text)',
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  cursor: 'pointer',
                  transition: 'var(--transition-smooth)'
                }}
              >
                Yes, Save Unassigned
              </button>

              <button
                onClick={() => {
                  setPendingCoursePayload(null);
                  setShowNoDeptConfirmModal(false);
                }}
                style={{
                  flex: 1,
                  padding: '12px',
                  borderRadius: 'var(--border-radius-sm)',
                  border: '1px solid var(--card-border)',
                  background: 'var(--card-bg)',
                  color: 'var(--foreground)',
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  cursor: 'pointer',
                  transition: 'var(--transition-smooth)'
                }}
              >
                Select Department
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default function AdminPage() {
  return (
    <React.Suspense fallback={
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Loading Admin Portal...</span>
      </div>
    }>
      <AdminPageContent />
    </React.Suspense>
  );
}
