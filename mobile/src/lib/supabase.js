import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://umvkvwxuhetklurvccns.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVtdmt2d3h1aGV0a2x1cnZjY25zIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODYyMTU3ODMsImV4cCI6MjEwMTc5MTc4M30.iodijhQBiHFnQ5Nnms-MJLs-Kzuomz99KA7zbD-IrDI';

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
