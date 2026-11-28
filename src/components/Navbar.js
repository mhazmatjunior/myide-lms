'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import Logo from './Logo';
import { Sun, Moon, LogOut, LayoutDashboard, ShieldCheck, Menu, X } from 'lucide-react';

export default function Navbar() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [theme, setTheme] = useState('dark');
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const getUserProfile = async (authUser) => {
      if (!authUser) return null;
      try {
        const { data: profile } = await supabase
          .from('profiles')
          .select('role, full_name')
          .eq('id', authUser.id)
          .maybeSingle();
        
        let finalProfile = profile;
        
        if (!finalProfile) {
          const metadata = authUser.user_metadata || {};
          const fallbackRole = metadata.role || 'user';
          const fallbackName = metadata.full_name || authUser.email.split('@')[0];
          
          const { data: upsertedProfile } = await supabase
            .from('profiles')
            .upsert({
              id: authUser.id,
              email: authUser.email,
              full_name: fallbackName,
              role: fallbackRole
            }, { onConflict: 'id' })
            .select('role, full_name')
            .maybeSingle();
            
          finalProfile = upsertedProfile;
        }
        
        const metaRole = authUser.user_metadata?.role || 'user';
        const metaName = authUser.user_metadata?.full_name || authUser.email.split('@')[0];

        return {
          ...authUser,
          role: finalProfile?.role || metaRole,
          full_name: finalProfile?.full_name || metaName
        };
      } catch (err) {
        const metaRole = authUser.user_metadata?.role || 'user';
        const metaName = authUser.user_metadata?.full_name || authUser.email.split('@')[0];
        return {
          ...authUser,
          role: metaRole,
          full_name: metaName
        };
      }
    };

    const checkUser = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user) {
        const fullUser = await getUserProfile(session.user);
        setUser(fullUser);
      } else {
        setUser(null);
      }
    };
    
    checkUser();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (session?.user) {
        const fullUser = await getUserProfile(session.user);
        setUser(fullUser);
      } else {
        setUser(null);
      }
    });

    const savedTheme = localStorage.getItem('theme');
    const initialTheme = savedTheme || 'dark';
    setTheme(initialTheme);
    document.documentElement.setAttribute('data-theme', initialTheme);

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [router]);

  // Prevent body scroll when drawer is open
  useEffect(() => {
    if (mobileOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [mobileOpen]);

  const toggleTheme = () => {
    const newTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(newTheme);
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('theme', newTheme);
  };

  const handleLogout = async () => {
    setMobileOpen(false);
    await supabase.auth.signOut();
    setUser(null);
    router.push('/');
  };

  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';

  return (
    <>
      <header 
        className="glass navbar-inner"
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 50,
          width: '100%',
          padding: '12px 24px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderBottom: '1px solid var(--card-border)',
          borderRadius: '0 0 var(--border-radius-md) var(--border-radius-md)'
        }}
      >
        <Link href="/dashboard">
          <Logo />
        </Link>

        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          {/* Desktop Navigation Links */}
          {user && (
            <nav className="nav-links-desktop">
              <Link 
                href="/dashboard"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8px 12px',
                  borderRadius: 'var(--border-radius-sm)',
                  fontSize: '0.9rem',
                  fontWeight: 600,
                  color: 'var(--foreground)',
                  transition: 'var(--transition-smooth)',
                  background: 'var(--accent-faint)'
                }}
                onMouseEnter={(e) => e.currentTarget.style.background = 'var(--accent-faint)'}
                onMouseLeave={(e) => e.currentTarget.style.background = 'var(--accent-faint)'}
              >
                <LayoutDashboard size={16} />
                Dashboard
              </Link>

              {isAdmin && (
                <Link 
                  href="/admin"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '8px 12px',
                    borderRadius: 'var(--border-radius-sm)',
                    fontSize: '0.9rem',
                    fontWeight: 600,
                    color: 'var(--foreground)',
                    transition: 'var(--transition-smooth)',
                    background: 'var(--accent-faint)'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.background = 'var(--accent-faint)'}
                  onMouseLeave={(e) => e.currentTarget.style.background = 'var(--accent-faint)'}
                >
                  <ShieldCheck size={16} style={{ color: 'var(--accent-text)' }} />
                  Admin Panel
                </Link>
              )}
            </nav>
          )}

          {/* Theme Toggle */}
          <button 
            onClick={toggleTheme}
            aria-label="Toggle Theme"
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--foreground)',
              padding: '8px',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'var(--transition-smooth)',
              backgroundColor: 'var(--accent-faint)'
            }}
            onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--accent-faint)'}
            onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'var(--accent-faint)'}
          >
            {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
          </button>

          {/* Desktop: User info + Logout */}
          {user && (
            <div className="nav-links-desktop" style={{ alignItems: 'center', gap: '12px', borderLeft: '1px solid var(--card-border)', paddingLeft: '16px' }}>
              <div className="nav-user-meta" style={{ display: 'flex', flexDirection: 'column', textAlign: 'right' }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>{user.full_name || user.email}</span>
                <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  {user.role}
                </span>
              </div>
              <button 
                onClick={handleLogout}
                aria-label="Logout"
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--foreground)',
                  padding: '8px',
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'var(--transition-smooth)',
                  backgroundColor: 'rgba(200, 50, 50, 0.05)'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = 'rgba(200, 50, 50, 0.15)';
                  e.currentTarget.style.color = '#c83232';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = 'rgba(200, 50, 50, 0.05)';
                  e.currentTarget.style.color = 'var(--foreground)';
                }}
              >
                <LogOut size={18} />
              </button>
            </div>
          )}

          {/* Mobile Hamburger */}
          {user && (
            <button
              className="nav-hamburger"
              aria-label="Open menu"
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={20} />
            </button>
          )}
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {user && (
        <div className={`nav-mobile-drawer${mobileOpen ? ' open' : ''}`}>
          <div className="nav-mobile-overlay" onClick={() => setMobileOpen(false)} />
          <nav className="nav-mobile-panel">
            {/* Close Button */}
            <button
              className="nav-mobile-close"
              aria-label="Close menu"
              onClick={() => setMobileOpen(false)}
            >
              <X size={20} />
            </button>

            {/* User Info Card */}
            <div className="nav-mobile-user-info">
              <div style={{ fontWeight: 700, fontSize: '1rem' }}>{user.full_name || user.email}</div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700, marginTop: '2px' }}>
                {user.role}
              </div>
            </div>

            <div style={{ height: '8px' }} />

            {/* Links */}
            <Link href="/dashboard" className="nav-mobile-link" onClick={() => setMobileOpen(false)}>
              <LayoutDashboard size={18} />
              Dashboard
            </Link>

            {isAdmin && (
              <Link href="/admin" className="nav-mobile-link" onClick={() => setMobileOpen(false)}>
                <ShieldCheck size={18} style={{ color: 'var(--accent-text)' }} />
                Admin Panel
              </Link>
            )}

            {/* Theme Toggle in Drawer */}
            <button
              className="nav-mobile-link"
              onClick={() => { toggleTheme(); }}
              style={{ marginTop: '4px' }}
            >
              {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
              {theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
            </button>

            {/* Logout */}
            <button className="nav-mobile-logout" onClick={handleLogout}>
              <LogOut size={18} />
              Sign Out
            </button>
          </nav>
        </div>
      )}
    </>
  );
}
