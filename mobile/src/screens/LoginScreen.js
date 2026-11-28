import React, { useState } from 'react';
import { StyleSheet, Text, View, TextInput, Pressable, ScrollView, ActivityIndicator } from 'react-native';
import { supabase } from '../lib/supabase';
import { themeColors, defaultRadius } from '../lib/theme';
import { ShieldCheck, User, Eye, EyeOff } from 'lucide-react-native';

export default function LoginScreen({ currentTheme, onLoginSuccess }) {
  const colors = themeColors[currentTheme];
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const handleLogin = async (inputEmail, inputPassword) => {
    setLoading(true);
    setErrorMessage('');
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: (inputEmail || '').trim(),
        password: (inputPassword || '').trim(),
      });
      if (error) {
        setErrorMessage(error.message);
      } else {
        onLoginSuccess(data.user);
      }
    } catch (err) {
      setErrorMessage('An unexpected error occurred.');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView 
      contentContainerStyle={[styles.container, { backgroundColor: colors.background }]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.cardBorder }]}>
        <Text style={[styles.logoText, { color: colors.foreground }]}>
          MY IDE
        </Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>
          Learning Platform
        </Text>

        {errorMessage ? (
          <View style={[styles.errorContainer, { backgroundColor: 'rgba(230, 70, 70, 0.1)', borderColor: 'rgba(230, 70, 70, 0.2)' }]}>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        <View style={styles.inputGroup}>
          <Text style={[styles.label, { color: colors.foregroundSoft }]}>Corporate Email</Text>
          <TextInput
            style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder, color: colors.foreground }]}
            placeholder="e.g. name@myide.com"
            placeholderTextColor={colors.textFaint}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />
        </View>

        <View style={styles.inputGroup}>
          <Text style={[styles.label, { color: colors.foregroundSoft }]}>Password</Text>
          <View style={styles.passwordWrapper}>
            <TextInput
              style={[styles.input, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder, color: colors.foreground, flex: 1, paddingRight: 40 }]}
              placeholder="Enter your security password"
              placeholderTextColor={colors.textFaint}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
            />
            <Pressable 
              style={styles.eyeIcon} 
              onPress={() => setShowPassword(!showPassword)}
            >
              {showPassword ? <EyeOff size={18} color={colors.textMuted} /> : <Eye size={18} color={colors.textMuted} />}
            </Pressable>
          </View>
        </View>

        <Pressable 
          style={({ pressed }) => [
            styles.submitButton, 
            { backgroundColor: colors.accent, opacity: pressed || loading ? 0.9 : 1 }
          ]}
          onPress={() => handleLogin(email, password)}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color={colors.primaryButtonText} size="small" />
          ) : (
            <Text style={[styles.submitButtonText, { color: colors.primaryButtonText }]}>Sign In to Training Portal</Text>
          )}
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    padding: 32,
    borderRadius: defaultRadius.lg,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 8,
  },
  logoText: {
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: 1.5,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 24,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  errorContainer: {
    padding: 12,
    borderRadius: defaultRadius.sm,
    borderWidth: 1,
    marginBottom: 16,
  },
  errorText: {
    color: '#e53935',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  inputGroup: {
    marginBottom: 16,
    width: '100%',
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
  },
  input: {
    width: '100%',
    padding: 12,
    borderRadius: defaultRadius.sm,
    borderWidth: 1,
    fontSize: 14,
  },
  passwordWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
  },
  eyeIcon: {
    position: 'absolute',
    right: 12,
    padding: 6,
  },
  submitButton: {
    width: '100%',
    padding: 14,
    borderRadius: defaultRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3,
  },
  submitButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  dividerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 20,
    width: '100%',
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    fontSize: 10,
    fontWeight: '800',
    marginHorizontal: 10,
    letterSpacing: 1,
  },
  sectionTitle: {
    fontSize: 10,
    fontWeight: '800',
    alignSelf: 'flex-start',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  quickGrid: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
    marginBottom: 4,
  },
  quickButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: 10,
    borderRadius: defaultRadius.sm,
    borderWidth: 1,
  },
  quickButtonText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
