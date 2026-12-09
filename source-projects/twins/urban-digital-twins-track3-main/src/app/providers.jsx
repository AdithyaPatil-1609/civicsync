// src/app/providers.jsx
"use client";
import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { SharedStateProvider } from "@/app/context/SharedStateContext";
import { SubscriptionProvider } from "@/app/context/SubscriptionContext";

const clerkEnabled = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

function AppStateProviders({ children, isSignedIn }) {
  return (
    <SubscriptionProvider isSignedIn={isSignedIn}>
      <SharedStateProvider>{children}</SharedStateProvider>
    </SubscriptionProvider>
  );
}

function AuthenticatedProviders({ children }) {
  const { isSignedIn } = useAuth();
  return <AppStateProviders isSignedIn={isSignedIn}>{children}</AppStateProviders>;
}

export default function Providers({ children }) {
  if (!clerkEnabled) {
    return <AppStateProviders isSignedIn={false}>{children}</AppStateProviders>;
  }

  return (
    <ClerkProvider>
      <AuthenticatedProviders>{children}</AuthenticatedProviders>
    </ClerkProvider>
  );
}
