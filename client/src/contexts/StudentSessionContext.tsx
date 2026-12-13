import type { ReactNode } from "react";
import { trpc } from "@/lib/trpc";
import { useForgetMember } from "@/components/member/MemberEntry";

// Compatibility for older consumers. No identity or personal data is restored from web storage.
export function StudentSessionProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
export function useStudentSession() {
  const me = trpc.studentAuth.me.useQuery(undefined, { retry: false, gcTime: 0, staleTime: 0 });
  const forget = useForgetMember();
  const login = trpc.studentAuth.login.useMutation();
  const logout = trpc.studentAuth.logout.useMutation({
    onSuccess: () => {
      forget();
      void me.refetch();
    },
  });
  return {
    session: me.data ?? null,
    isLoading: me.isLoading,
    isAuthenticated: !!me.data,
    isKioskMode: false,
    login: async (email: string, password: string) => {
      const result = await login.mutateAsync({ email, password });
      forget();
      await me.refetch();
      return result;
    },
    logout: () => logout.mutate(),
    refreshSession: () => me.refetch(),
  };
}
export function useStudentAuth() {
  const s = useStudentSession();
  return { ...s, student: s.session };
}
