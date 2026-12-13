import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "@/_core/hooks/useAuth";
import { Desk, Problem, Waiting } from "@/components/Commerce";
import { trpc } from "@/lib/trpc";

export function Onboarding() {
  const { user, loading } = useAuth();
  const [photo, setPhoto] = useState<string>();
  const [photoError, setPhotoError] = useState(false);
  const [reading, setReading] = useState(false);
  const save = trpc.user.completeOnboarding.useMutation({
    onSuccess: () => window.location.replace("/dashboard/command-center"),
  });
  if (loading)
    return (
      <Desk title="Your profile">
        <Waiting />
      </Desk>
    );
  if (!user) return <Navigate to="/owner" replace />;
  if (!user.activeOrgId) return <Navigate to="/owner/onboarding" replace />;
  return (
    <Desk title="Your profile" note="Choose how your team sees you.">
      <form
        onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const field = (key: string) => String(data.get(key) || "").trim();
          save.mutate({
            displayName: field("displayName"),
            preferredName: field("preferredName"),
            phone: field("phone"),
            bio: field("bio"),
            photoUrl: photo ?? user.photoUrl ?? "",
          });
        }}
      >
        <label>
          Display name
          <input
            required
            pattern=".*\S.*"
            name="displayName"
            maxLength={100}
            defaultValue={user.displayName || user.name || ""}
          />
        </label>
        <div className="dc-pair">
          <label>
            Preferred name
            <input
              name="preferredName"
              maxLength={100}
              defaultValue={user.preferredName || ""}
            />
          </label>
          <label>
            Phone
            <input
              name="phone"
              type="tel"
              maxLength={20}
              defaultValue={user.phone || ""}
            />
          </label>
        </div>
        <label>
          Bio
          <textarea
            name="bio"
            rows={3}
            maxLength={160}
            defaultValue={user.bio || ""}
          />
        </label>
        {(photo || user.photoUrl) && (
          <img
            alt="Profile preview"
            className="rounded-full size-16 object-cover"
            src={photo || user.photoUrl || undefined}
          />
        )}
        <label>
          Photo (optional)
          <input
            disabled={reading}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={e => {
              const file = e.target.files?.[0];
              if (!file) return;
              if (
                file.size > 1024 * 1024 ||
                !["image/png", "image/jpeg", "image/webp"].includes(file.type)
              ) {
                e.target.value = "";
                setPhotoError(true);
                return;
              }
              setPhotoError(false);
              setReading(true);
              const reader = new FileReader();
              reader.onload = () => setPhoto(String(reader.result));
              reader.onerror = () => setPhotoError(true);
              reader.onloadend = () => setReading(false);
              reader.readAsDataURL(file);
            }}
          />
        </label>
        {photoError && <Problem text="Choose a JPG, PNG or WebP up to 1 MB." />}
        {save.isError && (
          <Problem text="Your changes couldn’t be saved. Try again." />
        )}
        <button className="dc-btn primary" disabled={save.isPending || reading}>
          {save.isPending ? "Saving…" : "Save profile"}
        </button>
        <Link className="dc-link" to="/kai">
          Skip for now
        </Link>
      </form>
    </Desk>
  );
}
