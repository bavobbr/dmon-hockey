import { createContext, useContext, useEffect, useState } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  userRole: string | null;
  isAdmin: boolean;
  isModerator: boolean;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  userRole: null,
  isAdmin: false,
  isModerator: false,
  loading: true,
});

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [knownRole, setKnownRole] = useState<{ userId: string; role: string | null } | null>(null);

  const user = session?.user ?? null;
  const userId = user?.id;
  const accessToken = session?.access_token;

  useEffect(() => {
    const update = (session: Session | null) => {
      setSession(session);
      setSessionChecked(true);
    };
    // Set up auth state listener FIRST
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => update(session));
    // THEN check for existing session
    supabase.auth.getSession().then(({ data: { session } }) => update(session));

    return () => subscription.unsubscribe();
  }, []);

  // Fetch the role for each new login, and again when the token is renewed.
  useEffect(() => {
    if (!userId) return;
    let current = true;
    const fetchUserRole = async () => {
      const { data, error } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', userId)
        .single();
      if (!current) return;
      if (error) {
        console.error('Error fetching user role:', error);
        // Keep a role we already know: a brief failure must not close an open page.
        setKnownRole((known) => (known?.userId === userId ? known : { userId, role: null }));
        return;
      }
      setKnownRole({ userId, role: data?.role || 'member' });
    };
    fetchUserRole();
    return () => {
      current = false;
    };
  }, [userId, accessToken]);

  // Loading lasts until the role is known: until then, nobody can tell which
  // pages this user may open.
  const roleKnown = !!userId && knownRole?.userId === userId;
  const loading = !sessionChecked || (!!userId && !roleKnown);
  const userRole = roleKnown ? knownRole.role : null;
  const isAdmin = userRole === 'admin';
  const isModerator = userRole === 'moderator' || isAdmin;

  return (
    <AuthContext.Provider value={{
      user,
      session,
      userRole,
      isAdmin,
      isModerator,
      loading,
    }}>
      {children}
    </AuthContext.Provider>
  );
};
