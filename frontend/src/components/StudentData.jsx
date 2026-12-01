import React, { useEffect, useState } from "react";
import axios from "axios";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Check,
  Download,
  Link2,
  FolderKanban,
  Layers,
  Compass,
} from "lucide-react";
import { PageHeader } from "./brand";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { Avatar, AvatarImage, AvatarFallback } from "./ui/avatar";
import { Separator } from "./ui/separator";
import { EmptyState } from "./ui/empty-state";
import { Skeleton } from "./ui/skeleton";
import { BACKEND_URL } from "../lib/backend";
import { SafeImage } from "./ui/cover-status";

export default function StudentData({
  dis,
  isSiderVisible,
  toggleDashboard,
  openproject,
  ...props
}) {
  // Accept either a raw id string or a whole student object (team lists use
  // `{ id }`, students elsewhere use `_id`). Validate before fetching: a
  // missing id means "not loaded yet" (loading state), while a present but
  // malformed id is a real error (explicit error UI, no doomed request).
  const rawId = props.studata;
  const hasId = rawId !== null && rawId !== undefined;
  const projid = hasId && typeof rawId === "object" ? (rawId._id ?? rawId.id) : rawId;
  const isValidId = typeof projid === "string" && /^[0-9a-fA-F]{24}$/.test(projid);
  const [bookmark, setbookmark] = useState(0);
  const [showCopyMessage, setShowCopyMessage] = useState(false);

  const exit = async () => {
    dis();
  };
  const handleDownload = async () => {
    if (isSiderVisible && toggleDashboard) {
      await toggleDashboard();
    }
    alert(
      "Please enable background graphics in more settings for better output."
    );
    window.print();
  };
  const share = async () => {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/hrmain/${projid}`
      );
      setShowCopyMessage(true);
    } catch (err) {
      console.error("Failed to copy: ", err);
    }
  };
  const togglebookmark = async () => {
    if (!isValidId) {
      return;
    }
    try {
      if (bookmark === 1) {
        const response = await axios.post(
          `${BACKEND_URL}/en/removebookmark`,
          { data: projid }
        );
        if (response.data === "success") {
          setbookmark(0);
        }
      } else {
        const response = await axios.post(
          `${BACKEND_URL}/en/addbookmark`,
          { data: projid }
        );
        if (response.data === "success") {
          setbookmark(1);
        }
      }
    } catch (error) {
      console.error("Failed to update bookmark:", error);
    }
  };

  useEffect(() => {
    if (!isValidId) {
      return;
    }
    const checkbookmark = async () => {
      try {
        const response = await axios.post(
          `${BACKEND_URL}/en/checkbookmark`,
          { data: projid }
        );
        setbookmark(response.data);
      } catch (error) {
        console.error("Failed to check bookmark:", error);
      }
    };
    checkbookmark();
  }, [projid, isValidId]);

  const [studata, setstudata] = useState("null");
  const [projects, setprojects] = useState([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  // Settles the first fetch: "loading" until it succeeds or fails. Without
  // this the view renders fallback text ("Student", zero counts, "No
  // projects") as if it were a real — possibly empty — profile.
  const [fetchState, setFetchState] = useState("loading");
  const [projectsError, setProjectsError] = useState(false);
  // Reset per-student state when the id changes (render phase, so the commit
  // never paints the previous student's profile, projects, or bookmark state
  // while the new fetch is in flight).
  const [lastProjid, setLastProjid] = useState(projid);
  if (projid !== lastProjid) {
    setLastProjid(projid);
    setFetchState("loading");
    setstudata("null");
    setprojects([]);
    setbookmark(0);
    setProjectsError(false);
    setLoadingProjects(true);
  }

  useEffect(() => {
    if (!isValidId) {
      return;
    }
    setFetchState("loading");
    const fetchData = async () => {
      try {
        const response = await axios.post(
          `${BACKEND_URL}/en/getstudendata`,
          { data: projid }
        );
        setstudata(response.data);
        setFetchState("ready");
      } catch (error) {
        console.error("Failed to load student:", error);
        setFetchState("error");
      }
    };

    fetchData();
  }, [projid, isValidId]);

  useEffect(() => {
    // No student loaded yet (or id invalid): nothing to fetch projects for.
    // This also skips the initial fire with the "null" placeholder.
    if (!isValidId || !studata || studata === "null") {
      return;
    }
    const fetchprojdata = async () => {
      setLoadingProjects(true);
      try {
        const response = await axios.post(
          `${BACKEND_URL}/en/fetchprojdata`,
          { data: studata.projects }
        );
        setprojects(response.data);
        setProjectsError(false);
      } catch (error) {
        console.error("Failed to load projects:", error);
        setProjectsError(true);
      } finally {
        setLoadingProjects(false);
      }
    };
    fetchprojdata();
  }, [studata, isValidId]);

  const photo = studata?.photo
    ? `${BACKEND_URL}/en/image/${studata.photo}`
    : null;
  const name = studata?.student_name || "Student";
  const initials = String(name).trim().split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();
  const domains = Array.isArray(studata?.Domains) ? studata.Domains : [];
  const skillList = Array.isArray(studata?.skills) ? studata.skills : [];

  const stats = [
    { icon: FolderKanban, label: "Projects", value: studata?.projects?.length || 0 },
    { icon: Compass, label: "Domains", value: domains.length },
    { icon: Layers, label: "Skills", value: skillList.length },
  ];

  if (!hasId || (isValidId && fetchState === "loading")) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Student profile"
          title="Loading…"
          description="Fetching student profile…"
        />
        <Card className="overflow-hidden rounded-2xl">
          <CardContent className="space-y-3 pt-6">
            <Skeleton className="aspect-video w-full rounded-lg" />
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-4 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!isValidId || fetchState === "error") {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Student profile"
          title="Profile unavailable"
          description="This profile could not be loaded. The link may be invalid or the student may no longer exist."
          actions={
            <Button variant="outline" size="sm" onClick={exit} className="rounded-full">
              <ArrowLeft className="h-4 w-4" />
              Go back
            </Button>
          }
        />
        <EmptyState
          title="Could not load this profile"
          description="Check the link and try again, or pick another student from the list."
          action={
            <Button variant="outline" size="sm" onClick={exit} className="rounded-full">
              <ArrowLeft className="h-4 w-4" />
              Back to list
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Student profile"
        title={name}
        description={studata?.email_address || "Student profile"}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={togglebookmark} className="rounded-full">
              {bookmark === 1 ? (
                <BookmarkCheck className="h-4 w-4" />
              ) : (
                <Bookmark className="h-4 w-4" />
              )}
              {bookmark === 1 ? "Bookmarked" : "Bookmark"}
            </Button>
            <Button variant="outline" size="sm" onClick={handleDownload} className="rounded-full">
              <Download className="h-4 w-4" />
              Download
            </Button>
            <Button variant="outline" size="sm" onClick={share} className="rounded-full">
              {showCopyMessage ? (
                <Check className="h-4 w-4" />
              ) : (
                <Link2 className="h-4 w-4" />
              )}
              {showCopyMessage ? "Link Copied" : "Copy Link"}
            </Button>
            <Button variant="outline" size="sm" onClick={exit} className="rounded-full">
              <ArrowLeft className="h-4 w-4" />
              Exit
            </Button>
          </>
        }
      />

      <Card className="overflow-hidden rounded-2xl">
        <div className="bg-brand-gradient relative h-24 sm:h-28">
          <div
            className="pointer-events-none absolute inset-0 opacity-40"
            style={{
              backgroundImage:
                "radial-gradient(500px 200px at 15% 0%, rgba(255,255,255,.22), transparent), radial-gradient(420px 180px at 90% 100%, rgba(255,255,255,.14), transparent)",
            }}
          />
        </div>
        <CardContent className="pb-6">
          <div className="-mt-10 flex flex-col gap-4 sm:flex-row sm:items-end">
            <Avatar className="h-20 w-20 border-4 border-background shadow-lg">
              {photo ? <AvatarImage src={photo} alt="Profile" /> : null}
              <AvatarFallback className="bg-brand-gradient text-xl font-bold text-white">{initials}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <h2 className="font-display truncate text-xl font-bold tracking-tight sm:text-2xl">{name}</h2>
              <p className="truncate text-sm text-muted-foreground">{studata?.email_address}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {studata?.college_name && (
                  <Badge variant="secondary" className="rounded-full">{studata.college_name}</Badge>
                )}
                {studata?.field_name && (
                  <Badge variant="outline" className="rounded-full">{studata.field_name}</Badge>
                )}
              </div>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-3 gap-2">
            {stats.map((s) => (
              <div key={s.label} className="flex items-center gap-2.5 rounded-xl bg-muted/40 px-3 py-2.5">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-card ring-1 ring-border/60">
                  <s.icon className="h-4 w-4 text-primary" />
                </span>
                <span className="min-w-0">
                  <span className="font-display block text-base font-bold leading-none">{s.value}</span>
                  <span className="block truncate text-xs text-muted-foreground">{s.label}</span>
                </span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="rounded-2xl">
          <CardHeader className="pb-2">
            <CardTitle className="font-display flex items-center gap-2 text-base">
              <Compass className="h-4 w-4 text-primary" />
              Active domains
            </CardTitle>
          </CardHeader>
          <CardContent>
            {domains.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {domains.map((domain, index) => (
                  <Badge key={index} variant="secondary" className="rounded-full">
                    {domain}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">None</p>
            )}
          </CardContent>
        </Card>
        <Card className="rounded-2xl">
          <CardHeader className="pb-2">
            <CardTitle className="font-display flex items-center gap-2 text-base">
              <Layers className="h-4 w-4 text-primary" />
              Skills
            </CardTitle>
          </CardHeader>
          <CardContent>
            {skillList.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {skillList.map((skill, index) => (
                  <Badge key={index} variant="outline" className="rounded-full">
                    {skill}
                  </Badge>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">None</p>
            )}
          </CardContent>
        </Card>
      </div>

      {studata?.Description && (
        <Card className="rounded-2xl">
          <CardHeader className="pb-2">
            <CardTitle className="font-display text-base">Bio</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {studata.Description}
            </p>
          </CardContent>
        </Card>
      )}

      <div className="space-y-3">
        <h3 className="font-display text-lg font-semibold tracking-tight">
          Projects {projects.length > 0 ? `(${projects.length})` : ""}
        </h3>
        <Separator />
        {loadingProjects ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="space-y-2 rounded-xl border bg-card p-4">
                <Skeleton className="aspect-video w-full rounded-lg" />
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-full" />
              </div>
            ))}
          </div>
        ) : projects.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((project, index) => (
              <Card
                key={project._id || index}
                className="card-lift min-w-0 cursor-pointer overflow-hidden rounded-2xl"
                onClick={() => openproject && openproject(project._id)}
              >
                <div className="bg-brand-gradient relative aspect-video w-full overflow-hidden">
                  <SafeImage
                    src={`${BACKEND_URL}/en/image/${project.photo}`}
                    alt=""
                    fallbackSrc={null}
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                  <span className="font-display absolute inset-0 grid place-items-center text-2xl font-bold text-white">
                    {(project.Project_Name || "P").slice(0, 2).toUpperCase()}
                  </span>
                </div>
                <CardContent className="space-y-1.5 p-4">
                  <p className="font-display truncate text-sm font-semibold">
                    {project.Project_Name}
                  </p>
                  {project.Description && (
                    <p className="line-clamp-2 text-sm text-muted-foreground">
                      {project.Description}
                    </p>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        ) : projectsError ? (
          <EmptyState
            title="Couldn't load projects"
            description="Check your connection and try again."
          />
        ) : (
          <EmptyState
            title="No projects"
            description="This student has not published any projects yet."
          />
        )}
      </div>
    </div>
  );
}
