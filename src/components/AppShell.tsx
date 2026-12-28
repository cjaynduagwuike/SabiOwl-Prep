import { useEffect, useRef, useState } from "react";
import {
  Link,
  NavLink,
  useLocation,
  useNavigate,
  type To,
} from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "../context/useAuth";
import { useCourses } from "../context/useCourses";
import { MaterialIcon } from "./MaterialIcon";
import { GeneralTutor } from "./GeneralTutor";
import { FloatingTutorProvider } from "../context/FloatingTutorContext";

interface ShellLink {
  label: string;
  shortLabel: string;
  icon: string;
  to: To;
  isActive: (pathname: string, search: string) => boolean;
}

function getShellLinks(courseCode: string): ShellLink[] {
  const encodedCode = encodeURIComponent(courseCode);
  const cbt = `/course/${encodedCode}/cbt`;

  const links: ShellLink[] = [
    {
      label: "Today",
      shortLabel: "Today",
      icon: "today",
      to: "/dashboard",
      isActive: (pathname) => pathname === "/dashboard",
    },
    {
      label: "Courses",
      shortLabel: "Courses",
      icon: "menu_book",
      to: "/courses",
      isActive: (pathname) =>
        pathname === "/courses" ||
        (pathname.startsWith("/course/") && (pathname.endsWith("/blueprint") || pathname.endsWith("/study") || pathname.includes("/week/"))),
    },
    {
      label: "Practice",
      shortLabel: "Practice",
      icon: "edit_note",
      to: cbt,
      isActive: (pathname) =>
        pathname.startsWith("/course/") && pathname.endsWith("/cbt"),
    },
    {
      label: "Insights",
      shortLabel: "Insights",
      icon: "insights",
      to: "/insights",
      isActive: (pathname) =>
        pathname === "/insights" ||
        (pathname.startsWith("/course/") && pathname.endsWith("/insights")),
    },
    {
      label: "My Learning",
      shortLabel: "Learning",
      icon: "school",
      to: "/my-learning",
      isActive: (pathname) => pathname === "/my-learning",
    },
  ];
  return links;
}

function getInitials(name: string | null, email: string | undefined): string {
  const source = name?.trim() || email?.trim() || "Guest";
  const parts = source.includes("@")
    ? [source.split("@")[0] ?? source]
    : source.split(/\s+/);
  return parts
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

function academicContext(
  institutionName: string | undefined,
  level: number | null | undefined,
): string {
  if (!institutionName && level === null) {
    return "Academic profile not set";
  }
  const pieces = [
    institutionName,
    level === null || level === undefined ? undefined : `${level}L`,
  ].filter((piece): piece is string => Boolean(piece));
  return pieces.join(" · ") || "Academic profile not set";
}

function ShellLinkItem({
  item,
  compact,
}: {
  item: ShellLink;
  compact: boolean;
}) {
  const { pathname, search } = useLocation();
  const active = item.isActive(pathname, search);

  return (
    <NavLink
      to={item.to}
      aria-current={active ? "page" : undefined}
      className={`flex items-center justify-center gap-1.5 rounded px-2 py-2 text-label-sm transition-colors duration-state-change lg:justify-start lg:px-2.5 lg:text-label-lg ${
        active
          ? compact
            ? "font-semibold text-brand-navy lg:border-b-[3px] lg:border-brand-navy"
            : "border-b-[3px] border-brand-navy text-brand-navy"
          : "text-ink-secondary hover:bg-row-hover hover:text-ink-primary"
      } ${compact ? "min-w-0 flex-1 flex-col gap-0.5 px-0.5 py-1.5 text-[10px] lg:flex-none lg:flex-row lg:px-2.5 lg:py-2 lg:text-label-lg" : ""}`}
    >
      <MaterialIcon
        name={item.icon}
        className={compact ? "text-[19px] lg:hidden" : "text-[18px]"}
      />
      <span
        className={
          compact
            ? "max-w-full truncate whitespace-nowrap"
            : "whitespace-nowrap"
        }
      >
        {compact ? item.shortLabel : item.label}
      </span>
    </NavLink>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const {
    user,
    isAnonymous,
    isAdmin,
    profile,
    actionLoading,
    error,
    clearError,
    resetJudgeDemo,
    signOut,
  } = useAuth();
  const {
    activeCourse,
    selectedCourses,
    selectActiveCourseById,
    error: courseError,
  } = useCourses();
  const location = useLocation();
  const setupOnly = !profile?.department_id || !profile.institution_id || profile.level == null;
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const account = useRef<HTMLDivElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    function dismissOutside(event: Event) {
      if (event.target instanceof Node && !account.current?.contains(event.target)) setMenuOpen(false);
    }
    function dismissEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      setMenuOpen(false);
      accountButton.current?.focus();
    }
    document.addEventListener("pointerdown", dismissOutside, true);
    document.addEventListener("focusin", dismissOutside);
    document.addEventListener("keydown", dismissEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside, true);
      document.removeEventListener("focusin", dismissOutside);
      document.removeEventListener("keydown", dismissEscape);
    };
  }, [menuOpen]);
  const [menuMessage, setMenuMessage] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [tutorHiddenByPage, setTutorHiddenByPage] = useState(false);

  const creatorView = location.pathname === "/creator";
  const showCreatorTab = isAnonymous || isAdmin || user?.app_metadata.role === "creator";
  const shellLinks = getShellLinks(activeCourse?.code ?? "MTH 101");
  const name =
    profile?.first_name ||
    profile?.display_name ||
    user?.email ||
    (isAnonymous ? "Demo" : "Student");
  const avatarUrl =
    profile?.avatar_url ||
    (typeof user?.user_metadata?.avatar_url === "string"
      ? user.user_metadata.avatar_url
      : typeof user?.user_metadata?.picture === "string"
        ? user.user_metadata.picture
        : null);
  const context = academicContext(profile?.institution?.name, profile?.level);
  const roleLabel = isAnonymous ? "Judge Demo" : isAdmin ? "Admin" : "Student";

  async function handleRestartDemo() {
    setMenuMessage(null);
    try {
      await resetJudgeDemo();
      setMenuOpen(false);
      navigate("/dashboard", { replace: true });
    } catch {
      setMenuMessage(null);
    }
  }

  async function handleSignOut() {
    try {
      await signOut();
      navigate("/login", { replace: true });
    } catch {
      setMenuMessage("Sign out failed. Please try again.");
    }
  }

  async function handleActiveCourseChange(courseId: string) {
    try {
      await selectActiveCourseById(courseId);
      const selectedCourse = selectedCourses.find(
        (course) => course.id === courseId,
      );
      const courseRoute = location.pathname.match(
        /^\/course\/[^/]+\/(blueprint|study|cbt|insights)$/,
      );
      if (selectedCourse && courseRoute) {
        navigate(
          `/course/${encodeURIComponent(selectedCourse.code)}/${courseRoute[1]}`,
        );
      }
      setMenuMessage(null);
      setMenuOpen(false);
      accountButton.current?.focus();
    } catch (courseSelectError) {
      setMenuMessage(
        courseSelectError instanceof Error
          ? courseSelectError.message
          : "Could not change the active course.",
      );
    }
  }

  return (
    <div className="academic-shell min-h-screen bg-canvas text-ink-primary">
      <header className="masthead sticky top-0 z-40 h-header-h border-b border-divider bg-paper">
        <div className="mx-auto flex h-full max-w-[1240px] items-center gap-3 px-4 md:px-6">
          <Link
            to={setupOnly ? "/onboarding" : "/dashboard"}
            className="flex min-w-0 shrink-0 items-center gap-2"
            aria-label="SabiOwl Prep, Today"
          >
            <span className="h-[52px] w-[52px] shrink-0 overflow-hidden rounded">
              <img
                src="/sabiowl-mark.svg"
                alt=""
                className="h-full w-full object-contain"
              />
            </span>
            <span className="wordmark whitespace-nowrap text-[12px] font-extrabold text-brand-navy sm:text-title-md">
              SabiOwl{" "}
              <span className="font-semibold text-brand-teal">Prep</span>
            </span>
          </Link>

          <nav
            aria-label="Primary Navigation"
            className="hidden min-w-0 flex-1 items-center justify-start gap-0.5 pl-4 lg:flex"
          >
            {!setupOnly && shellLinks.map((item) => (
              <ShellLinkItem key={item.label} item={item} compact={false} />
            ))}
          </nav>

          <div className="ml-auto flex min-w-0 items-center gap-2">
            <GeneralTutor key={user?.id} hidden={tutorHiddenByPage || setupOnly} showLauncher={location.pathname !== "/dashboard"} />
            {profile?.level && <span className="hidden max-w-24 shrink-0 truncate rounded-full border border-divider bg-canvas px-2.5 py-1 text-label-sm font-semibold text-ink-secondary 2xl:inline">{profile.level}L{profile.department?.code ? ` · ${profile.department.code}` : ""}</span>}
            <div className="relative" ref={account} onKeyDown={(event) => {
              if (event.target instanceof HTMLSelectElement || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
              event.preventDefault();
              setMenuOpen(true);
              const step = event.key === "ArrowDown" ? 1 : -1;
              requestAnimationFrame(() => {
                const items = Array.from(account.current?.querySelectorAll<HTMLElement>('#profile-menu [role="menuitem"]:not(:disabled)') ?? []);
                const index = items.findIndex(item => item === document.activeElement);
                items[index < 0 ? (step > 0 ? 0 : items.length - 1) : (index + step + items.length) % items.length]?.focus();
              });
            }}>
              <button
                ref={accountButton}
                aria-haspopup="menu"
                type="button"
                className="flex h-9 items-center gap-2 rounded-full border border-divider bg-paper px-1.5 pr-2.5 transition-colors duration-state-change hover:bg-row-hover"
                aria-expanded={menuOpen}
                aria-controls="profile-menu"
                aria-label={`Open ${roleLabel} account menu`}
                onClick={() => setMenuOpen((open) => !open)}
              >
                <span className="grid h-7 w-7 place-items-center overflow-hidden rounded-full bg-brand-navy text-label-sm font-bold text-on-brand-navy">
                  {avatarUrl && !avatarFailed ? (
                    <img
                      src={avatarUrl}
                      alt={name}
                      className="h-full w-full object-cover"
                      onError={() => setAvatarFailed(true)}
                    />
                  ) : (
                    getInitials(
                      profile?.first_name ?? profile?.display_name ?? null,
                      user?.email,
                    )
                  )}
                </span>
                <span className="hidden truncate text-label-sm font-semibold text-ink-primary sm:inline sm:max-w-44 md:max-w-56 lg:hidden xl:inline xl:max-w-36">
                  {isAnonymous ? "Demo" : name}
                </span>
                <MaterialIcon name="expand_more" className="text-[17px]" />
              </button>

              {menuOpen && (
                <div
                  id="profile-menu"
                  role="menu"
                  aria-label="Account options"
                  className="absolute right-0 top-[calc(100%+8px)] z-50 w-[min(288px,calc(100vw-24px))] border border-divider bg-paper p-3"
                >
                  <div className="border-b border-divider pb-3">
                    <p className="break-words text-title-md font-semibold text-ink-primary">
                      {isAnonymous ? "Anonymous Judge Demo" : name}
                    </p>
                    {user?.email && (
                      <p className="mt-1 break-words text-body-sm text-ink-secondary">
                        {user.email}
                      </p>
                    )}
                    <p className="mt-1 text-body-sm text-ink-secondary">
                      {context}
                    </p>
                    {activeCourse && (
                      <p className="mt-1 text-body-sm text-ink-secondary">
                        Active course: {activeCourse.code}
                      </p>
                    )}
                    {selectedCourses.length > 1 && (
                      <label className="mt-3 block">
                        <span className="mb-1 block text-label-sm font-semibold text-ink-secondary">
                          Switch active course
                        </span>
                        <select
                          aria-label="Switch active course"
                          value={activeCourse?.id ?? ""}
                          onChange={(event) =>
                            handleActiveCourseChange(event.target.value)
                          }
                          className="min-h-10 w-full rounded border border-divider bg-paper px-2 text-body-sm text-ink-primary"
                        >
                          {selectedCourses.map((course) => (
                            <option key={course.id} value={course.id}>
                              {course.code} · {course.title}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <span className="mt-2 inline-flex rounded-full border border-badge-border bg-badge-fill px-2 py-0.5 text-label-sm font-semibold text-badge-ink">
                      {roleLabel}
                    </span>
                  </div>

                  <div className="space-y-1 py-2">
                    {showCreatorTab && <button
                      type="button"
                      role="menuitem"
                      className="flex w-full items-center gap-2 rounded px-2 py-2 text-left text-body-sm text-ink-primary hover:bg-row-hover"
                      onClick={() => {
                        setMenuOpen(false);
                        navigate(creatorView ? "/dashboard" : "/creator");
                      }}
                    >
                      <MaterialIcon
                        name={creatorView ? "school" : "edit_note"}
                      />
                      {creatorView
                        ? "Switch to Student view"
                        : "Switch to Creator view"}
                    </button>}
                    <Link
                      role="menuitem"
                      to="/onboarding"
                      className="flex items-center gap-2 rounded px-2 py-2 text-body-sm text-ink-primary hover:bg-row-hover"
                      onClick={() => setMenuOpen(false)}
                    >
                      <MaterialIcon name="tune" />
                      School and courses
                    </Link>
                    <Link role="menuitem" to="/support" className="flex items-center gap-2 rounded px-2 py-2 text-body-sm text-ink-primary hover:bg-row-hover" onClick={() => setMenuOpen(false)}><MaterialIcon name="help" />Support</Link>
                    {isAnonymous && (
                      <button
                        type="button"
                        role="menuitem"
                        className="flex w-full items-center gap-2 rounded px-2 py-2 text-left text-body-sm text-ink-primary hover:bg-row-hover disabled:opacity-60"
                        disabled={actionLoading}
                        onClick={() => void handleRestartDemo()}
                      >
                        <MaterialIcon name="restart_alt" />
                        {actionLoading ? "Restarting demo…" : "Restart demo"}
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      className="flex w-full items-center gap-2 rounded px-2 py-2 text-left text-body-sm text-ink-primary hover:bg-row-hover disabled:opacity-60"
                      disabled={actionLoading}
                      onClick={() => void handleSignOut()}
                    >
                      <MaterialIcon name="logout" />
                      {actionLoading ? "Working…" : "Sign Out"}
                    </button>
                  </div>

                  {(menuMessage || error || courseError) && (
                    <p
                      className="border-t border-divider pt-2 text-body-sm text-alert-crimson"
                      role="status"
                    >
                      {menuMessage || error || courseError}
                    </p>
                  )}
                  {error && (
                    <button
                      type="button"
                      className="mt-2 text-label-sm font-semibold text-brand-navy underline"
                      onClick={clearError}
                    >
                      Dismiss error
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="min-w-0 pb-12 focus:outline-none" id="main-content" tabIndex={-1}>
        <div className="mx-auto w-full min-w-0 max-w-[1200px] px-4 py-6 sm:py-8 md:px-6">
          <FloatingTutorProvider onHiddenChange={setTutorHiddenByPage}>{children}</FloatingTutorProvider>
        </div>
      </main>

      <nav
        aria-label="Mobile Navigation" hidden={setupOnly}
        className="fixed inset-x-0 bottom-0 z-40 flex h-16 items-center justify-around border-t border-divider bg-paper px-1 lg:hidden"
      >
        {!setupOnly && shellLinks.map((item) => (
          <ShellLinkItem key={item.label} item={item} compact />
        ))}
      </nav>
    </div>
  );
}
