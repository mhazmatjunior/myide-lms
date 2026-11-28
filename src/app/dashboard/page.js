'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { parseCourseDepartments, getSortedCourses } from '@/lib/courseUtils';
import { DEPARTMENTS_WITH_ALL } from '@/lib/departments';
import { parseCourseLockMetadata, evaluateCourseLockStatus } from '@/lib/courseLockUtils';
import { BookOpen, Award, Clock, ArrowRight, Play, Eye, Lock, Unlock, Calendar, AlertTriangle, Filter } from 'lucide-react';

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [courses, setCourses] = useState([]);
  const [courseProgress, setCourseProgress] = useState({}); // courseId -> { completed, total, percentage }
  const [totalTime, setTotalTime] = useState(0); // in seconds
  const [loading, setLoading] = useState(true);
  const [selectedDeptFilter, setSelectedDeptFilter] = useState('All');

  useEffect(() => {
    let intervalId = null;

    const fetchDashboardData = async (isBackground = false) => {
      if (!isBackground) setLoading(true);
      
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) {
        router.push('/');
        return;
      }
      
      let role = 'user';
      let fullName = session.user.email.split('@')[0];
      let userDepts = [];
      try {
        const { data: profile } = await supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
        if (profile) {
          role = profile.role;
          fullName = profile.full_name || fullName;
          userDepts = Array.isArray(profile.departments) ? profile.departments : [];
        }
      } catch (err) {
        console.error('Error fetching profile for dashboard:', err);
      }

      setUser({
        ...session.user,
        role: role,
        full_name: fullName,
        departments: userDepts
      });
      const userId = session.user.id;

      try {
        const { data: coursesData } = await supabase.from('courses').select('*');
        const { data: modulesData } = await supabase.from('modules').select('*');
        const { data: lessonsData } = await supabase.from('lessons').select('*');
        
        const { data: progressData } = await supabase.from('user_progress').select('*').eq('user_id', userId);
        const { data: timeLogsData } = await supabase.from('time_tracking_logs').select('*').eq('user_id', userId);

        const enrichedAllCourses = (coursesData || []).map(c => {
          const parsed = parseCourseDepartments(c);
          return {
            ...c,
            cleanDescription: parsed.cleanDescription,
            departments: parsed.departments
          };
        });

        let visibleCourses = enrichedAllCourses;
        if (role !== 'super_admin') {
          visibleCourses = visibleCourses.filter(course => {
            if (!course.departments || !Array.isArray(course.departments) || course.departments.length === 0) {
              return false;
            }
            if (!userDepts || userDepts.length === 0) {
              return false;
            }
            return course.departments.some(d => userDepts.includes(d));
          });
        }

        const coursesWithLockStatus = visibleCourses.map(c => {
          const lockStatus = evaluateCourseLockStatus(c, userId, role);
          return {
            ...c,
            lockStatus
          };
        });
        setCourses(getSortedCourses(coursesWithLockStatus));

        const activeCourseIds = coursesWithLockStatus
          .filter(c => !c.lockStatus.isLocked)
          .map(c => c.id);

        const validModules = (modulesData || []).filter(m => activeCourseIds.includes(m.course_id));
        const validModuleIds = validModules.map(m => m.id);
        const validLessons = (lessonsData || []).filter(l => validModuleIds.includes(l.module_id));
        const validLessonIds = validLessons.map(l => l.id);

        let logsTime = 0;
        if (timeLogsData) {
          logsTime = timeLogsData
            .filter(l => validLessonIds.includes(l.lesson_id))
            .reduce((acc, curr) => acc + (curr.seconds_watched || 0), 0);
        }

        let progressTime = 0;
        if (progressData) {
          progressTime = progressData
            .filter(p => validLessonIds.includes(p.lesson_id))
            .reduce((acc, curr) => acc + (curr.watch_time || 0), 0);
        }

        setTotalTime(Math.max(logsTime, progressTime));

        const courseLessonCounts = {};
        coursesWithLockStatus.forEach(c => {
          courseLessonCounts[c.id] = { total: 0, completed: 0 };
        });

        validLessons.forEach(lesson => {
          const module = validModules.find(m => m.id === lesson.module_id);
          if (module && courseLessonCounts[module.course_id]) {
            courseLessonCounts[module.course_id].total += 1;
            const isCompleted = progressData?.some(p => p.lesson_id === lesson.id && p.completed);
            if (isCompleted) {
              courseLessonCounts[module.course_id].completed += 1;
            }
          }
        });

        const progressMap = {};
        Object.keys(courseLessonCounts).forEach(courseId => {
          const { total, completed } = courseLessonCounts[courseId];
          const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;
          progressMap[courseId] = { total, completed, percentage };
        });

        setCourseProgress(progressMap);
      } catch (err) {
        console.error('Error fetching dashboard data:', err);
      } finally {
        if (!isBackground) setLoading(false);
      }
    };

    fetchDashboardData(false);

    intervalId = setInterval(() => {
      fetchDashboardData(true);
    }, 12000);

    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [router]);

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

  if (loading) {
    return (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
          <div 
            style={{
              width: '40px',
              height: '40px',
              border: '3px solid var(--card-border)',
              borderTopColor: 'var(--accent)',
              borderRadius: '50%',
              animation: 'spin 1s linear infinite'
            }}
          />
          <style>{`
            @keyframes spin {
              0% { transform: rotate(0deg); }
              100% { transform: rotate(360deg); }
            }
          `}</style>
          <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Loading Dashboard...</span>
        </div>
      </div>
    );
  }

  // Calculate overall stats
  const totalCourses = courses.length;
  const completedCourses = Object.values(courseProgress).filter(p => p.percentage === 100 && p.total > 0).length;

  return (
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
      {/* Compact Header: Welcome + Stats in one row */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {/* Welcome line */}
        <div className="dashboard-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h1 style={{ fontSize: '1.9rem', fontWeight: 800, color: 'var(--foreground)', lineHeight: 1.15 }}>
              Welcome back, {user?.full_name || 'Learner'} 👋
            </h1>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginTop: '2px' }}>
              Track your professional training goals and courses.
            </p>
          </div>
        </div>

        {/* Compact inline stats strip */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
          {/* Stat pill: Assigned Courses */}
          <div className="glass" style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 16px', borderRadius: '99px', border: '1px solid var(--card-border)', flex: '1 1 auto', minWidth: '140px' }}>
            <div style={{ background: 'var(--accent-faint)', color: 'var(--accent-text)', padding: '7px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <BookOpen size={16} />
            </div>
            <div>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>Assigned</div>
              <div style={{ fontSize: '1.3rem', fontWeight: 800, lineHeight: 1.1 }}>{totalCourses}</div>
            </div>
          </div>

          {/* Stat pill: Completed */}
          <div className="glass" style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 16px', borderRadius: '99px', border: '1px solid var(--card-border)', flex: '1 1 auto', minWidth: '140px' }}>
            <div style={{ background: 'var(--accent-faint)', color: 'var(--accent-text)', padding: '7px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Award size={16} />
            </div>
            <div>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>Completed</div>
              <div style={{ fontSize: '1.3rem', fontWeight: 800, lineHeight: 1.1 }}>{completedCourses} <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 500 }}>/ {totalCourses}</span></div>
            </div>
          </div>

          {/* Stat pill: Watch Time */}
          <div className="glass" style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 16px', borderRadius: '99px', border: '1px solid var(--card-border)', flex: '1 1 auto', minWidth: '140px' }}>
            <div style={{ background: 'var(--accent-faint)', color: 'var(--accent-text)', padding: '7px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Clock size={16} />
            </div>
            <div>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap' }}>Watch Time</div>
              <div style={{ fontSize: '1.3rem', fontWeight: 800, lineHeight: 1.1 }}>{formatTime(totalTime)}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Courses Section */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginTop: '-4px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{ width: '4px', height: '22px', background: 'var(--accent)', borderRadius: '2px' }} />
            <h2 style={{ fontSize: '1.3rem', fontWeight: 800 }}>Your Training Curriculum</h2>
          </div>

          {/* Department Filter Tabs for Superadmin & Multi-Dept Users */}
          {(user?.role === 'super_admin' || (user?.departments && user.departments.length > 1)) && (
            <div style={{ display: 'flex', gap: '6px', overflowX: 'auto', paddingBottom: '4px', maxWidth: '100%' }}>
              {DEPARTMENTS_WITH_ALL.map(dept => {
                const isSelected = selectedDeptFilter === dept;
                return (
                  <button
                    key={dept}
                    type="button"
                    onClick={() => setSelectedDeptFilter(dept)}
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
          )}
        </div>

        {courses.length === 0 ? (
          <div className="glass" style={{ padding: '48px', borderRadius: 'var(--border-radius-md)', textAlign: 'center', color: 'var(--text-muted)' }}>
            No courses available yet. Contact an administrator to assign courses.
          </div>
        ) : (
          <div 
            className="dashboard-courses-grid"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
              gap: '24px'
            }}
          >
            {courses
              .filter(course => {
                if (selectedDeptFilter === 'All') return true;
                return Array.isArray(course.departments) && course.departments.includes(selectedDeptFilter);
              })
              .map(course => {
              const lockStatus = course.lockStatus || evaluateCourseLockStatus(course, user?.id, user?.role);
              const isLocked = lockStatus.isLocked;
              const progress = courseProgress[course.id] || { completed: 0, total: 0, percentage: 0 };
              const hasThumbnail = course.thumbnail_url && (course.thumbnail_url.startsWith('http') || course.thumbnail_url.startsWith('/') || course.thumbnail_url.startsWith('data:'));

              return (
                <div 
                  key={course.id}
                  className="glass"
                  style={{
                    borderRadius: 'var(--border-radius-md)',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    border: '1px solid var(--card-border)',
                    transition: 'var(--transition-smooth)',
                    position: 'relative'
                  }}
                  onMouseEnter={(e) => {
                    if (!isLocked) {
                      e.currentTarget.style.transform = 'translateY(-4px)';
                      e.currentTarget.style.borderColor = 'var(--accent)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!isLocked) {
                      e.currentTarget.style.transform = 'translateY(0)';
                      e.currentTarget.style.borderColor = 'var(--card-border)';
                    }
                  }}
                >
                  {/* Professional Full-Card 16:9 Cover Banner Header */}
                  <div 
                    style={{
                      width: '100%',
                      height: '180px',
                      position: 'relative',
                      background: 'linear-gradient(135deg, #231A2E 0%, #2F2340 100%)',
                      overflow: 'hidden',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    {hasThumbnail ? (
                      <img 
                        src={course.thumbnail_url} 
                        alt={course.title} 
                        style={{ 
                          width: '100%', 
                          height: '100%', 
                          objectFit: 'cover'
                        }} 
                      />
                    ) : (
                      <span style={{ fontSize: '3.5rem', opacity: 0.8 }}>🎙️</span>
                    )}

                    {/* Gradient Overlay */}
                    <div 
                      style={{
                        position: 'absolute',
                        inset: 0,
                        background: 'linear-gradient(to top, rgba(35, 26, 46, 0.95) 0%, rgba(35, 26, 46, 0.2) 60%, transparent 100%)'
                      }}
                    />

                    {/* Status Badges Overlay */}
                    <div style={{ position: 'absolute', top: '12px', right: '12px', display: 'flex', flexDirection: 'column', gap: '6px', alignItems: 'flex-end', zIndex: 2 }}>
                      {isLocked ? (
                        <span style={{ background: 'rgba(239, 68, 68, 0.9)', color: '#fff', fontSize: '0.72rem', fontWeight: 800, padding: '3px 9px', borderRadius: '20px', display: 'flex', alignItems: 'center', gap: '4px', boxShadow: '0 4px 12px rgba(0,0,0,0.3)' }}>
                          <Lock size={11} />
                          Locked
                        </span>
                      ) : lockStatus.scheduledDate ? (
                        <span style={{ background: 'rgba(35, 26, 46, 0.9)', color: 'var(--accent-text)', border: '1px solid var(--accent)', fontSize: '0.72rem', fontWeight: 700, padding: '4px 10px', borderRadius: '20px', display: 'flex', alignItems: 'center', gap: '5px', boxShadow: '0 4px 12px rgba(0,0,0,0.3)', backdropFilter: 'blur(4px)' }}>
                          <Calendar size={12} />
                          Locks {new Date(lockStatus.scheduledDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </span>
                      ) : lockStatus.isUserUnlockedOverride ? (
                        <span style={{ background: 'rgba(16, 185, 129, 0.9)', color: '#fff', fontSize: '0.72rem', fontWeight: 800, padding: '4px 10px', borderRadius: '20px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <Unlock size={12} />
                          Special Extension
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {/* Card Content Details */}
                  <div style={{ padding: '20px 24px 16px 24px' }}>
                    <h3 style={{ fontSize: '1.25rem', fontWeight: 700, lineHeight: 1.25 }}>
                      {course.title}
                    </h3>
                    
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', marginTop: '8px', lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                      {course.cleanDescription || course.description || 'No description provided.'}
                    </p>

                    {/* Subtle Lock Reason if present */}
                    {isLocked && lockStatus.reason ? (
                      <p style={{ fontSize: '0.78rem', color: '#ef4444', marginTop: '6px', fontStyle: 'italic' }}>
                        🔒 Note: {lockStatus.reason}
                      </p>
                    ) : null}
                  </div>

                  <div 
                    style={{ 
                      padding: '16px 24px 24px 24px', 
                      background: 'rgba(212, 172, 144, 0.02)', 
                      borderTop: '1px solid var(--card-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '16px'
                    }}
                  >
                    {/* Progress Bar */}
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', fontSize: '0.8rem', fontWeight: 600 }}>
                        <span style={{ color: 'var(--text-muted)' }}>Progress ({progress.completed}/{progress.total} lessons)</span>
                        <span style={{ color: isLocked ? 'var(--text-muted)' : 'var(--accent-text)' }}>{progress.percentage}%</span>
                      </div>
                      <div style={{ width: '100%', height: '6px', background: 'rgba(212, 172, 144, 0.1)', borderRadius: '3px', overflow: 'hidden' }}>
                        <div 
                          style={{ 
                            width: `${progress.percentage}%`, 
                            height: '100%', 
                            background: isLocked ? '#9ca3af' : 'var(--accent)', 
                            borderRadius: '3px',
                            transition: 'width 0.8s cubic-bezier(0.16, 1, 0.3, 1)'
                          }} 
                        />
                      </div>
                    </div>

                    {/* Action Button */}
                    {isLocked ? (
                      <button
                        disabled
                        style={{
                          width: '100%',
                          padding: '12px',
                          borderRadius: 'var(--border-radius-sm)',
                          background: 'rgba(239, 68, 68, 0.1)',
                          border: '1px solid rgba(239, 68, 68, 0.25)',
                          color: '#ef4444',
                          fontWeight: 700,
                          fontSize: '0.88rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '8px',
                          cursor: 'not-allowed'
                        }}
                      >
                        <Lock size={15} />
                        Locked by Admin
                      </button>
                    ) : (
                      <Link 
                        href={`/courses/${course.id}`}
                        style={{
                          width: '100%',
                          padding: '12px',
                          borderRadius: 'var(--border-radius-sm)',
                          background: progress.percentage === 100 ? 'rgba(212, 172, 144, 0.1)' : 'var(--accent)',
                          color: progress.percentage === 100 ? 'var(--foreground)' : 'var(--primary-button-text)',
                          fontWeight: 700,
                          fontSize: '0.9rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '8px',
                          transition: 'var(--transition-smooth)'
                        }}
                      >
                        {progress.percentage === 100 ? (
                          <>
                            <Eye size={16} /> Review Course
                          </>
                        ) : progress.percentage > 0 ? (
                          <>
                            <Play size={16} /> Continue Learning
                          </>
                        ) : (
                          <>
                            <Play size={16} /> Start Course <ArrowRight size={16} />
                          </>
                        )}
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
