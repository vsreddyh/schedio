import React, { useState, useEffect, useRef, useMemo } from "react";
import { Home, FolderKanban, Compass, Heart, Info, Search, Sparkles, Upload, ArrowRight, ArrowDownWideNarrow, AlertTriangle } from "lucide-react";
import HomePage from "./HomePage.jsx";
import StudentProfile from "./StudentProfile.jsx";
import ProjectDisplay from "./ProjectDisplay.jsx";
import DomainClick from "./DomainClick.jsx";
import { useNavigate, useParams } from "react-router-dom";
import axios from "axios";
import StudentProjectProfile from "./studentProjectPortfolio.jsx";
import AboutUs from "./AboutUs.jsx";
import { AppShell } from "./app-shell";
import { Input } from "./ui/input";
import { Tabs, TabsList, TabsTrigger } from "./ui/tabs";
import { Card, CardContent } from "./ui/card";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { Skeleton } from "./ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { BACKEND_URL } from "../lib/backend";

const NAV = [
  { key: "home", label: "Home", icon: <Home className="h-4 w-4" />, to: "/main" },
  { key: "my-project", label: "My Project", icon: <FolderKanban className="h-4 w-4" />, to: "/main" },
  { key: "explore", label: "Explore", icon: <Compass className="h-4 w-4" />, to: "/main" },
  { key: "liked", label: "Liked", icon: <Heart className="h-4 w-4" />, to: "/main" },
  { key: "about", label: "About", icon: <Info className="h-4 w-4" />, to: "/main" },
];

const DOMAIN_PILLS = [
  "All",
  "Web development",
  "Software development",
  "Artificial Intelligence and Robotics",
  "Healthcare",
  "Cyber Security",
  "E-Commerce and Marketplace development",
];

function displayToNav(display) {
  if (display === 1) return "my-project";
  if (display === 2) return "explore";
  if (display === 5) return "about";
  if (display === 6) return "liked";
  return "home";
}

export default function HomeComponents({ checkSession }) {
  const expiredRef = useRef(false);
  const [studentproj, setStudentproj] = useState([]);
  const [studentdetail, setStudentdetail] = useState([]);

  const navigate = useNavigate();

  const [display, setDisplay] = useState(0);
  const [, setTerm] = useState("");
  const [searchterm, setSearchterm] = useState("");
  const [suggestions, setSugesstions] = useState([]);
  const [, setSkillprj] = useState("");
  const { projid } = useParams();
  const [sendDataToStudent, setSendDataToStudent] = useState(null);
  const [prevdisplay, setPrevdisplay] = useState(0);
  const [optionclick, setOptionclick] = useState(0);
  const [pill, setPill] = useState("All");
  const [sortBy, setSortBy] = useState("recent");
  // Tracks whether the profile fetch has succeeded: until then the header
  // account slot shows a neutral skeleton instead of logged-out CTAs.
  // Set only on success (see CollegeMain): failures keep the skeleton rather
  // than flashing signed-out CTAs on a session-guarded route.
  const [profileLoaded, setProfileLoaded] = useState(false);
  // True once the project list has settled (success or failure). The hero
  // badges render skeletons until then instead of flashing wrong zeros.
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  // True when the last liked-projects fetch failed: the liked list shows an
  // error state instead of stale search results (or a misleading empty list).
  // Scoped to the liked view only; search flows keep their existing behavior.
  const [likedError, setLikedError] = useState(false);

  const handleOptionClick = (index) => {
    setOptionclick(index);
    setPrevdisplay(index);
    setDisplay(index);
  };

  const handleNavKey = (key) => {
    // The header stays visible from the project detail view (display 4),
    // where the inner tab bar is hidden: leaving must reset the URL and the
    // detail state like killpage does, or refresh/share/back would reopen
    // the stale detail via the useEffect [projid]. The navigate is gated on
    // projid alone (also covers a stale :projid URL on a list view), while
    // the detail state is cleared only when detail is showing.
    if (projid) {
      navigate("/main", { replace: true });
    }
    if (display === 4 || sendDataToStudent) {
      setSendDataToStudent(null);
    }
    // A new explicit navigation supersedes any link error.
    setLinkError(false);
    if (key === "my-project") {
      handleOptionClick(1);
      handlestudentdetail();
      handlegetproject();
    } else if (key === "explore") {
      handleOptionClick(2);
    } else if (key === "liked") {
      // Synchronous switch like the other branches: prevdisplay lands on the
      // destination so the useEffect [projid] reset converges instead of
      // clobbering, and a fetch failure still leaves a list view (never a
      // broken detail). optionclick is intentionally untouched so back-nav
      // from the liked list returns to the source tab.
      setPrevdisplay(6);
      refreshLikedList();
    } else if (key === "about") {
      handleOptionClick(5);
    } else {
      handleOptionClick(0);
    }
  };

  const handlesearchClick = async (inputData) => {
    if (inputData !== "") {
      setTerm(inputData);
      try {
        const response = await axios.get(
          `${BACKEND_URL}/en/getsearchbyclick?term=${encodeURIComponent(inputData)}`
        );
        const data = response.data;
        setSugesstions(data);
        setPrevdisplay(display);
        setDisplay(3);
      } catch (error) {
        console.error("Error fetching suggestions:", error);
      }
    }
  };
  const handleDomainClick = async (inputData) => {
    setTerm(inputData);
    try {
      const response = await axios.get(
        `${BACKEND_URL}/en/getdomainbyclick?term=${encodeURIComponent(inputData)}`
      );
      const data = response.data;
      setSugesstions(data);
      setPrevdisplay(display);
      setDisplay(3);
    } catch (error) {
      console.error("Error fetching suggestions:", error);
    }
  };
  // Fetch-only: tab switching and prevdisplay bookkeeping happen
  // synchronously in handleNavKey, so a slow/failed fetch can neither lose
  // to the useEffect [projid] reset nor strand the view on empty detail.
  // Failures raise likedError (error empty-state) instead of leaving stale
  // search results behind.
  const handlelikeClick = async () => {
    try {
      const response = await axios.get(
        `${BACKEND_URL}/en/getlikedprojects`
      );
      setSugesstions(response.data);
      setLikedError(false);
    } catch (error) {
      console.error("Error fetching suggestions:", error);
      setLikedError(true);
    }
  };

  // Enter (or re-enter) the liked list with a fresh fetch: the suggestions
  // array is shared with search, so landing on display 6 must clear it first
  // or stale search results render under the "Liked projects" heading.
  const refreshLikedList = () => {
    setDisplay(6);
    setSugesstions([]);
    setLikedError(false);
    handlelikeClick();
  };
  const handlebackClick = () => {
    try {
      if (display === prevdisplay) {
        setDisplay(optionclick);
      } else if (prevdisplay === 6 && display === 3) {
        // Returning to the liked list from search results: the shared
        // suggestions array still holds the search results, so refetch
        // instead of rendering them under the "Liked projects" heading.
        // (Back from project detail needs no refetch — opening detail never
        // touches suggestions, so the liked list is still intact there.)
        refreshLikedList();
      } else {
        setDisplay(prevdisplay);
      }
    } catch (error) {
      console.error("error occurred:", error);
    }
  };
  // "Back to dashboard" from results: deterministic return to the Discover
  // feed, independent of the prevdisplay back-stack — there is always an
  // escape, never a dead end. Resets the stack (prevdisplay/optionclick) and
  // the shared search state so later clears/back-navs cannot jump back to
  // the stale tab.
  const handlebackDashboard = () => {
    setSearchterm("");
    setPill("All");
    setSugesstions([]);
    setLikedError(false);
    handleOptionClick(0);
  };
  // Open a project: optimistic state for an instant render plus a deep-link
  // navigation so the detail view is refresh/share/back-button safe (#181)
  // and survives any state reset. The [projid] effect validates the id via
  // /en/validateurl (invalid → clean /main, network failure → retry banner).
  const handleclick = (data) => {
    if (!data) return;
    setPrevdisplay(display);
    setDisplay(4);
    setSendDataToStudent(data);
    navigate(`/main/${data}`);
  };

  // Transient deep-link validation failure (network/5xx). Unlike an invalid
  // id, this is *unknown* — not "not found" — so the URL is kept for retry
  // and an error banner with retry is shown instead of navigating away.
  const [linkError, setLinkError] = useState(false);
  const handleprojectprofile = async () => {
    try {
      if (projid) {
        setLinkError(false);
        const response = await axios.get(
          `${BACKEND_URL}/en/validateurl?projid=${projid}`
        );
        if (response.data === 1) {
          setDisplay(4);
          setSendDataToStudent(projid);
          setLinkError(false);
        } else {
          navigate("/main", { replace: true });
          setLinkError(false);
        }
      }
    } catch (error) {
      console.error("Error fetching data:", error);
      if (projid) {
        setLinkError(true);
      }
    }
  };

  const handlesearchchange = async (event) => {
    event.preventDefault();
    setSearchterm(event.target.value);
    if (event.target.value.trim() === "") {
      if (prevdisplay === 6) {
        // Clearing a search that started from Liked: same refetch as Go
        // back, or the just-typed search results would render as liked.
        refreshLikedList();
      } else {
        setDisplay(prevdisplay);
      }
      return;
    }
  };
  const deletesession = async () => {
    try {
      await axios.post(`${BACKEND_URL}/en/deletesession`);
      await checkSession();
    } catch (error) {
      console.error("Error deleting session:", error);
    }
  };
  const handlestudentdetail = async () => {
    try {
      const response = await axios.get(
        `${BACKEND_URL}/en/getstudentdetails`
      );
      const data = response.data;
      setStudentdetail(data);
      setProfileLoaded(true);
    } catch (error) {
      console.error("error occurred:", error);
    }
  };
  const handlegetproject = async () => {
    try {
      const response = await axios.get(
        `${BACKEND_URL}/en/getstudentproject`
      );
      const data = response.data;
      setStudentproj(data);
    } catch (error) {
      console.error("error occurred:", error);
    } finally {
      setProjectsLoaded(true);
    }
  };
  const handleskillprj = async (skillname) => {
    setSkillprj(skillname);
    try {
      const response = await axios.get(
        `${BACKEND_URL}/en/getskillprj?term=${encodeURIComponent(skillname)}`
      );
      const data = response.data;
      setSugesstions(data);
      setPrevdisplay(display);
      setDisplay(3);
    } catch (error) {
      console.error("error occurred:", error);
    }
  };

  const handleskillList = async (skillList) => {
    try {
      const response = await axios.get(
        `${BACKEND_URL}/en/getskillList?term=${encodeURIComponent(skillList)}`
      );
      const data = response.data;
      setSugesstions(data);
      setPrevdisplay(display);
      setDisplay(3);
    } catch (error) {
      console.error("error occurred:", error);
    }
  };

  const killpage = () => {
    if (projid) {
      navigate("/main", { replace: true });
    }
    setDisplay(prevdisplay);
    setSendDataToStudent(null);
  };

  useEffect(() => {
    if (!projid) {
      setDisplay(prevdisplay);
      setSendDataToStudent(null);
      setLinkError(false);
    } else if (projid) {
      handleprojectprofile(projid);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projid]);

  useEffect(() => {
    handlestudentdetail();
    handlegetproject();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const intervalId = setInterval(async () => {
      try {
        const response = await axios.get(
          `${BACKEND_URL}/checksessionexpiry`
        );
        if (response.data === 0 && !expiredRef.current) {
          expiredRef.current = true;
          try {
            clearInterval(intervalId);
            await checkSession();
            navigate("/", {
              replace: true,
              state: { sessionExpired: true },
            });
          } catch (error) {}
        }
      } catch (error) {
        console.error("Error checking session expiry:", error);
      }
    }, 10000);

    return () => clearInterval(intervalId);
  }, [checkSession, navigate]);

  const active = displayToNav(display);
  const shellUser = {
    name: studentdetail?.student_name || "",
    email: studentdetail?.email_address || "",
    photo: studentdetail?.photo
      ? `${BACKEND_URL}/en/image/${studentdetail.photo}`
      : null,
  };

  const greetingName = useMemo(() => {
    const full = studentdetail?.student_name || "";
    return full.split(" ")[0] || "there";
  }, [studentdetail]);

  const totalLikes = useMemo(
    () => (Array.isArray(studentproj) ? studentproj.reduce((sum, p) => sum + (p?.Likes ?? 0), 0) : 0),
    [studentproj]
  );

  const pickPill = (name) => {
    setPill(name);
    if (name === "All") {
      handleOptionClick(0);
    } else {
      handleDomainClick(name);
    }
  };

  return (
    <AppShell
      user={shellUser.name ? shellUser : null}
      onLogout={deletesession}
      nav={NAV}
      active={active}
      onNavigate={handleNavKey}
      userLoading={!profileLoaded}
    >
      {linkError && projid && (
        <div className="mb-4 flex flex-col gap-3 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm sm:flex-row sm:items-center" role="alert">
          <p className="flex min-w-0 flex-1 items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
            <span className="truncate">Couldn&apos;t open this link. Check your connection and try again.</span>
          </p>
          <div className="flex shrink-0 gap-2">
            <Button size="sm" onClick={() => { setLinkError(false); handleprojectprofile(); }} className="rounded-full">
              Try again
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate("/main", { replace: true })} className="rounded-full">
              Go home
            </Button>
          </div>
        </div>
      )}
      {display !== 4 && (
        <>
      {/* Welcome banner */}
      <Card className="bg-brand-gradient mb-6 overflow-hidden border-0 text-white">
        <CardContent className="relative flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div
            className="pointer-events-none absolute inset-0 opacity-40"
            style={{
              backgroundImage:
                "radial-gradient(500px 220px at 15% 0%, rgba(255,255,255,.22), transparent), radial-gradient(420px 200px at 90% 100%, rgba(255,255,255,.14), transparent)",
            }}
          />
          <div className="relative min-w-0">
            <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-white/75">
              <Sparkles className="h-3.5 w-3.5" />
              Student workspace
            </p>
            <h1 className="font-display text-2xl font-bold tracking-tight text-balance sm:text-3xl">
              Welcome back, {greetingName}
            </h1>
            <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-white/80">
              Showcase your builds, explore peer projects and get discovered by recruiters.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {projectsLoaded ? (
                <>
                  <Badge variant="secondary" className="border-0 bg-white/15 px-3 py-1 text-white">
                    {studentproj?.length ?? 0} projects
                  </Badge>
                  <Badge variant="secondary" className="border-0 bg-white/15 px-3 py-1 text-white">
                    {totalLikes} likes earned
                  </Badge>
                </>
              ) : (
                <>
                  <Skeleton className="h-[26px] w-28 rounded-full bg-white/15" />
                  <Skeleton className="h-[26px] w-32 rounded-full bg-white/15" />
                </>
              )}
              {studentdetail?.college_name && (
                <Badge variant="secondary" className="border-0 bg-white/15 px-3 py-1 text-white">
                  {studentdetail.college_name}
                </Badge>
              )}
            </div>
          </div>
          <div className="relative flex shrink-0 flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => handleNavKey("my-project")}
              className="border-0 bg-white text-sm text-indigo-700 hover:bg-white/90"
            >
              <Upload className="h-4 w-4" />
              My projects
            </Button>
            <Button
              variant="outline"
              onClick={() => handleNavKey("explore")}
              className="border-white/30 bg-white/10 text-sm text-white hover:bg-white/20 hover:text-white"
            >
              Explore
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Filter toolbar (scrolls away) */}
      <Card className="glass mb-6 rounded-2xl">
        <CardContent className="flex flex-col gap-3 p-4">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <form
              className="relative flex-1"
              onSubmit={(e) => {
                e.preventDefault();
                handlesearchClick(searchterm);
              }}
            >
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                placeholder="Search for projects"
                value={searchterm}
                onChange={handlesearchchange}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    handlesearchClick(searchterm);
                  }
                }}
                className="rounded-full pl-8"
              />
            </form>
            <div className="flex items-center gap-2">
              <ArrowDownWideNarrow className="h-4 w-4 text-muted-foreground" />
              <Select value={sortBy} onValueChange={setSortBy}>
                <SelectTrigger className="w-36 rounded-full">
                  <SelectValue placeholder="Sort" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="recent">Most recent</SelectItem>
                  <SelectItem value="liked">Most liked</SelectItem>
                  <SelectItem value="az">Name A–Z</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {DOMAIN_PILLS.map((name) => (
              <Badge
                key={name}
                variant={pill === name ? "default" : "outline"}
                className="shrink-0 cursor-pointer rounded-full px-3 py-1"
                onClick={() => pickPill(name)}
              >
                {name}
              </Badge>
            ))}
          </div>
        </CardContent>
      </Card>
      {/* Slim sticky tab bar: solid background (no ghosting), narrow strip so
        scrolled content stays reachable. Flush under the header on desktop;
        clears the two-row mobile header (nav row) below lg. */}
      <div className="sticky top-32 z-30 mb-6 lg:top-16">
        <Tabs value={active} onValueChange={handleNavKey} className="w-full">
          <TabsList className="flex w-full gap-1 overflow-x-auto rounded-full border border-border bg-card p-1 shadow-sm">
            {NAV.map((item) => (
              <TabsTrigger
                key={item.key}
                value={item.key}
                className="flex-1 gap-1.5 whitespace-nowrap rounded-full text-xs sm:text-sm"
                // Radix only calls onValueChange when the value changes, so
                // re-selecting the active tab would do nothing while the
                // header button for the same key always navigates. Fire
                // exactly in that gap so both controls behave identically.
                onClick={() => {
                  if (active === item.key) {
                    handleNavKey(item.key);
                  }
                }}
              >
                <span className="hidden sm:inline">{item.icon}</span>
                {item.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
        </>
      )}

      {display === 0 && (
        <HomePage
          handleOptionClick={handleOptionClick}
          handleDomainClick={handleDomainClick}
          handleclick={handleclick}
        />
      )}
      {display === 1 && (
        <StudentProfile
          studentproj={studentproj}
          handlestudentdetail={handlestudentdetail}
          studentdetail={studentdetail}
          handleclick={handleclick}
        />
      )}
      {display === 2 && (
        <ProjectDisplay
          handleskillprj={handleskillprj}
          handleskillList={handleskillList}
          handlesearchchange={handlesearchchange}
          handleclick={handleclick}
        />
      )}
      {(display === 3 || display === 6) && (
        <DomainClick
          suggestions={suggestions}
          handlebackClick={handlebackClick}
          handlebackDashboard={handlebackDashboard}
          handleclick={handleclick}
          mode={display === 6 ? "liked" : "search"}
          loadError={display === 6 && likedError}
          onRetry={handlelikeClick}
        />
      )}
      {display === 4 && (
        <StudentProjectProfile
          studata={sendDataToStudent}
          dis={killpage}
          handleprojectprofile={handleprojectprofile}
        />
      )}
      {display === 5 && <AboutUs embedded />}
    </AppShell>
  );
}
