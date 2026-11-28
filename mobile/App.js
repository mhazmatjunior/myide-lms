import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, SafeAreaView, Pressable, ActivityIndicator, StatusBar, Platform } from 'react-native';
import { supabase } from './src/lib/supabase';
import { themeColors, defaultRadius } from './src/lib/theme';
import LoginScreen from './src/screens/LoginScreen';
import DashboardScreen from './src/screens/DashboardScreen';
import CoursePlayerScreen from './src/screens/CoursePlayerScreen';
import AdminScreen from './src/screens/AdminScreen';
import { Sun, Moon, LogOut, LayoutDashboard, ShieldCheck, Menu, X } from 'lucide-react-native';

export default function App() {
  const [theme, setTheme] = useState('dark');
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  
  // Navigation states
  const [currentScreen, setCurrentScreen] = useState('login'); // login, dashboard, player, admin
  const [selectedCourse, setSelectedCourse] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const colors = themeColors[theme];

  useEffect(() => {
    // Check initial session
    supabase.auth.getSession().then(({ data: { session } }) => {
      handleUserSession(session?.user || null);
    });

    // Listen to changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      handleUserSession(session?.user || null);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const handleUserSession = async (authUser) => {
    if (!authUser) {
      setUser(null);
      setCurrentScreen('login');
      setLoading(false);
      return;
    }

    try {
      // Sync or fetch profile details
      const { data: profile } = await supabase
        .from('profiles')
        .select('role, full_name, departments')
        .eq('id', authUser.id)
        .maybeSingle();

      let finalProfile = profile;

      if (!finalProfile) {
        // Self healing insert
        const metadata = authUser.user_metadata || {};
        const fallbackName = metadata.full_name || authUser.email.split('@')[0];
        const fallbackRole = metadata.role || 'user';
        const fallbackDepts = metadata.departments || [];

        const { data: newProfile } = await supabase
          .from('profiles')
          .upsert({
            id: authUser.id,
            email: authUser.email,
            full_name: fallbackName,
            role: fallbackRole,
            departments: fallbackDepts
          }, { onConflict: 'id' })
          .select('role, full_name, departments')
          .maybeSingle();

        if (newProfile) finalProfile = newProfile;
      }

      setUser({
        ...authUser,
        role: finalProfile?.role || 'user',
        full_name: finalProfile?.full_name || authUser.email.split('@')[0],
        departments: Array.isArray(finalProfile?.departments) ? finalProfile.departments : (authUser.user_metadata?.departments || [])
      });
      setCurrentScreen('dashboard');
    } catch (err) {
      console.warn('Error loading user profile:', err);
      setUser(authUser);
      setCurrentScreen('dashboard');
    } finally {
      setLoading(false);
    }
  };

  const toggleTheme = () => {
    setTheme(theme === 'light' ? 'dark' : 'light');
  };

  const handleLogout = async () => {
    setMobileMenuOpen(false);
    setLoading(true);
    await supabase.auth.signOut();
  };

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.accent} size="large" />
      </View>
    );
  }

  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <StatusBar hidden={true} />
      
      {/* Universal Header - Rendered only when user is logged in */}
      {user ? (
        <View style={[styles.header, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}>
          <Text style={[styles.logoText, { color: colors.foreground }]}>
            MY IDE
          </Text>

          <View style={styles.headerRight}>
            {/* Theme Toggle */}
            <Pressable 
              style={[styles.iconBtn, { backgroundColor: colors.accentFaint }]} 
              onPress={toggleTheme}
            >
              {theme === 'light' ? <Moon size={16} color={colors.foreground} /> : <Sun size={16} color={colors.foreground} />}
            </Pressable>

            {/* Hamburger Button */}
            <Pressable 
              style={[styles.iconBtn, { backgroundColor: colors.accentFaint }]}
              onPress={() => setMobileMenuOpen(true)}
            >
              <Menu size={16} color={colors.foreground} />
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Main Drawer Overlay Menu */}
      {mobileMenuOpen && user ? (
        <View style={styles.drawerOverlay}>
          <Pressable style={styles.drawerBackdrop} onPress={() => setMobileMenuOpen(false)} />
          <View style={[styles.drawerPanel, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}>
            
            {/* Close drawer */}
            <Pressable 
              style={[styles.drawerClose, { borderColor: colors.cardBorder }]}
              onPress={() => setMobileMenuOpen(false)}
            >
              <X size={16} color={colors.foreground} />
            </Pressable>

            {/* User Meta Card */}
            <View style={[styles.userCard, { backgroundColor: colors.surfaceRaised, borderColor: colors.cardBorder }]}>
              <Text style={[styles.userName, { color: colors.foreground }]} numberOfLines={1}>{user.full_name}</Text>
              <Text style={[styles.userRole, { color: colors.textMuted }]}>{user.role}</Text>
            </View>

            <View style={styles.drawerLinks}>
              <Pressable 
                style={[styles.drawerLinkBtn, { backgroundColor: colors.accentFaint }]}
                onPress={() => {
                  setMobileMenuOpen(false);
                  setCurrentScreen('dashboard');
                }}
              >
                <LayoutDashboard size={16} color={colors.foreground} />
                <Text style={[styles.drawerLinkText, { color: colors.foreground }]}>Dashboard</Text>
              </Pressable>

              {isAdmin ? (
                <Pressable 
                  style={[styles.drawerLinkBtn, { backgroundColor: colors.accentFaint }]}
                  onPress={() => {
                    setMobileMenuOpen(false);
                    setCurrentScreen('admin');
                  }}
                >
                  <ShieldCheck size={16} color={colors.accent} />
                  <Text style={[styles.drawerLinkText, { color: colors.foreground }]}>Admin Panel</Text>
                </Pressable>
              ) : null}

              <Pressable 
                style={styles.logoutBtn}
                onPress={handleLogout}
              >
                <LogOut size={16} color="#c83232" />
                <Text style={styles.logoutText}>Sign Out</Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}

      {/* Screen Router */}
      <View style={styles.routerContainer}>
        {currentScreen === 'login' && (
          <LoginScreen 
            currentTheme={theme} 
            onLoginSuccess={(loggedUser) => handleUserSession(loggedUser)} 
          />
        )}
        {currentScreen === 'dashboard' && (
          <DashboardScreen 
            user={user} 
            currentTheme={theme} 
            onSelectCourse={(course) => {
              setSelectedCourse(course);
              setCurrentScreen('player');
            }} 
            onNavigateToAdmin={() => setCurrentScreen('admin')}
          />
        )}
        {currentScreen === 'player' && (
          <CoursePlayerScreen 
            user={user} 
            course={selectedCourse} 
            currentTheme={theme} 
            onBackToDashboard={() => setCurrentScreen('dashboard')} 
          />
        )}
        {currentScreen === 'admin' && (
          <AdminScreen 
            user={user} 
            currentTheme={theme} 
            onBackToDashboard={() => setCurrentScreen('dashboard')} 
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? 12 : 0,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  logoText: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 1,
  },
  headerRight: {
    flexDirection: 'row',
    gap: 8,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  routerContainer: {
    flex: 1,
  },
  drawerOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 999,
    flexDirection: 'row',
  },
  drawerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  drawerPanel: {
    width: 260,
    height: '100%',
    borderLeftWidth: 1,
    padding: 20,
    gap: 16,
  },
  drawerClose: {
    alignSelf: 'flex-end',
    width: 32,
    height: 32,
    borderRadius: defaultRadius.sm,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  userCard: {
    padding: 12,
    borderRadius: defaultRadius.sm,
    borderWidth: 1,
  },
  userName: {
    fontSize: 13,
    fontWeight: '800',
  },
  userRole: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginTop: 2,
  },
  drawerLinks: {
    gap: 8,
  },
  drawerLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: defaultRadius.sm,
  },
  drawerLinkText: {
    fontSize: 13,
    fontWeight: '700',
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: defaultRadius.sm,
    backgroundColor: 'rgba(200, 50, 50, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(200, 50, 50, 0.2)',
    marginTop: 8,
  },
  logoutText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#c83232',
  },
});
