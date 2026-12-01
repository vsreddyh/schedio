import React, { useEffect, useState, useRef } from "react";
import Chart from "chart.js/auto";
import axios from "axios";
import { CalendarDays, BarChart3, PieChart, FolderKanban } from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "./ui/card";
import { Label } from "./ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { Skeleton } from "./ui/skeleton";
import { PageHeader } from "./brand";
import NothingHere from "./nothinghere";
import ProjectCard from "./ProjectCard";
import { BACKEND_URL } from "../lib/backend";

const currentYear = new Date().getFullYear();
const YEARS = Array.from({ length: 22 }, (_, i) => String(currentYear - i));

const DOUGHNUT_PALETTE = [
  "#6366f1", "#8b5cf6", "#a855f7", "#d946ef",
  "#6366f1", "#818cf8", "#c084fc", "#e879f9",
  "#4f46e5", "#7c3aed", "#06b6d4", "#f59e0b",
];

const GRID_COLOR = "rgba(148, 163, 184, 0.18)";
const TICK_COLOR = "#94a3b8";

const Graph = ({ handleclick, receivedData, selectedYear, handleYearChange }) => {
  const [suggestions, setsuggestions] = useState([]);
  const [college, setCollege] = useState("");
  const [collegeprj, setCollegePrj] = useState([]);
  const [noofprj, setNoofprj] = useState(0);
  const [domainprj, setDomainprj] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getproj();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receivedData, selectedYear]);

  // Guards out-of-order year/sort responses: only the latest request may
  // write list state, so a slow earlier response can neither resurrect stale
  // cards nor clear a newer error state.
  const listReqRef = useRef(0);

  const getproj = async () => {
    const reqId = ++listReqRef.current;
    const isLatest = () => listReqRef.current === reqId;
    try {
      setLoading(true);
      // Year comes from the constrained dropdown (default "2024"); fall back
      // defensively so a missing value can never query ?term=undefined.
      const term = /^\d{4}$/.test(String(selectedYear)) ? selectedYear : "2024";
      const response = await axios.post(
        `${BACKEND_URL}/en/collegeprojectsdisplay?term=${encodeURIComponent(term)}`,
        { receivedData }
      );
      if (!isLatest()) return;
      setsuggestions(response.data.list);
      setCollege(response.data.college);
    } catch (error) {
      console.error("Error fetching projects:", error);
      // Never leave a stale year's cards under the new year's count/headings.
      if (!isLatest()) return;
      setsuggestions([]);
    } finally {
      if (isLatest()) setLoading(false);
    }
  };

  useEffect(() => {
    const getNoofprojects = async () => {
      const response = await axios.get(
        `${BACKEND_URL}/en/getnoofprj?term=${encodeURIComponent(selectedYear)}`
      );
      setNoofprj(response.data);
    };
    getNoofprojects();
  }, [selectedYear]);

  useEffect(() => {
    const handlecollegeprojects = async () => {
      try {
        const response = await axios.get(
          `${BACKEND_URL}/en/getcollegeprojects?term=${encodeURIComponent(selectedYear)}`
        );
        setCollegePrj(response.data);
      } catch (error) {
        console.error("Error fetching college projects:", error);
      }
    };
    handlecollegeprojects();
  }, [selectedYear]);

  useEffect(() => {
    const handledomainprojects = async () => {
      try {
        const response = await axios.get(
          `${BACKEND_URL}/en/getcolldomainprojects?term=${encodeURIComponent(selectedYear)}`
        );
        setDomainprj(response.data);
      } catch (error) {
        console.error("Error fetching college projects:", error);
      }
    };
    handledomainprojects();
  }, [selectedYear]);

  const monthlyChartRef = useRef(null);
  const domainChartRef = useRef(null);

  useEffect(() => {
    if (!collegeprj) return;
    if (monthlyChartRef.current) {
      monthlyChartRef.current.destroy();
      monthlyChartRef.current = null;
    }
    const el = document.getElementById("monthlyChart");
    if (!el) return;
    const ctx = el.getContext("2d");
    const gradient = ctx.createLinearGradient(0, 0, 0, 240);
    gradient.addColorStop(0, "rgba(99, 102, 241, 0.95)");
    gradient.addColorStop(0.55, "rgba(124, 58, 237, 0.85)");
    gradient.addColorStop(1, "rgba(168, 85, 247, 0.55)");
    monthlyChartRef.current = new Chart(ctx, {
      type: "bar",
      data: {
        labels: collegeprj.map((entry) => entry.month),
        datasets: [
          {
            label: `Projects (${selectedYear})`,
            data: collegeprj.map((entry) => entry.projectsCount),
            backgroundColor: gradient,
            hoverBackgroundColor: "rgba(99, 102, 241, 1)",
            borderRadius: 8,
            borderSkipped: false,
            maxBarThickness: 44,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "rgba(15, 15, 35, 0.92)",
            titleColor: "#fff",
            bodyColor: "#e2e8f0",
            padding: 12,
            cornerRadius: 10,
            displayColors: false,
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: TICK_COLOR, font: { size: 11 } },
          },
          y: {
            beginAtZero: true,
            grid: { color: GRID_COLOR },
            ticks: { color: TICK_COLOR, precision: 0, font: { size: 11 } },
          },
        },
      },
    });
    return () => {
      if (monthlyChartRef.current) {
        monthlyChartRef.current.destroy();
        monthlyChartRef.current = null;
      }
    };
  }, [selectedYear, collegeprj]);

  useEffect(() => {
    if (!domainprj) return;
    if (domainChartRef.current) {
      domainChartRef.current.destroy();
      domainChartRef.current = null;
    }
    const el = document.getElementById("domainChart");
    if (!el) return;
    const ctx = el.getContext("2d");
    const colors = domainprj.map(
      (_, i) => DOUGHNUT_PALETTE[i % DOUGHNUT_PALETTE.length]
    );
    domainChartRef.current = new Chart(ctx, {
      type: "doughnut",
      data: {
        labels: domainprj.map((entry) => entry.domain),
        datasets: [
          {
            label: `Projects (${selectedYear})`,
            data: domainprj.map((entry) => entry.projectsCount),
            backgroundColor: colors,
            hoverOffset: 8,
            borderWidth: 2,
            borderColor: "rgba(255, 255, 255, 0.6)",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "62%",
        plugins: {
          legend: {
            position: "bottom",
            labels: {
              color: TICK_COLOR,
              boxWidth: 12,
              boxHeight: 12,
              borderRadius: 4,
              useBorderRadius: true,
              padding: 14,
              font: { size: 11 },
            },
          },
          tooltip: {
            backgroundColor: "rgba(15, 15, 35, 0.92)",
            titleColor: "#fff",
            bodyColor: "#e2e8f0",
            padding: 12,
            cornerRadius: 10,
          },
        },
      },
    });
    return () => {
      if (domainChartRef.current) {
        domainChartRef.current.destroy();
        domainChartRef.current = null;
      }
    };
  }, [selectedYear, domainprj]);

  const onYearChange = (value) => {
    handleYearChange({ target: { value } });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Analytics"
        title={college || "College dashboard"}
        description={`${noofprj} project${Number(noofprj) === 1 ? "" : "s"} uploaded in ${selectedYear}`}
        actions={
          <div className="glass flex items-center gap-2 rounded-full border px-3 py-1.5">
            <CalendarDays className="h-4 w-4 text-primary" />
            <Label htmlFor="yearSelector" className="text-sm font-medium">Year</Label>
            <Select value={String(selectedYear)} onValueChange={onYearChange}>
              <SelectTrigger id="yearSelector" className="h-8 w-[110px] rounded-full border-0 bg-transparent shadow-none">
                <SelectValue placeholder="Year" />
              </SelectTrigger>
              <SelectContent>
                {YEARS.map((y) => (
                  <SelectItem key={y} value={y}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="card-lift overflow-hidden">
          <CardHeader className="flex flex-row items-center gap-3 space-y-0">
            <span className="bg-brand-gradient grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white shadow-lg shadow-indigo-600/25">
              <BarChart3 className="h-5 w-5" />
            </span>
            <div>
              <CardTitle className="font-display text-base">Monthly uploads</CardTitle>
              <CardDescription>Projects uploaded per month in {selectedYear}</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <canvas id="monthlyChart" className="h-full w-full" />
            </div>
          </CardContent>
        </Card>
        <Card className="card-lift overflow-hidden">
          <CardHeader className="flex flex-row items-center gap-3 space-y-0">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-500 text-white shadow-lg shadow-fuchsia-600/25">
              <PieChart className="h-5 w-5" />
            </span>
            <div>
              <CardTitle className="font-display text-base">Projects by domain</CardTitle>
              <CardDescription>Domain mix in {selectedYear}</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <canvas id="domainChart" className="h-full w-full" />
            </div>
          </CardContent>
        </Card>
      </div>

      <div>
        <div className="mb-3 flex items-center gap-2">
          <FolderKanban className="h-5 w-5 text-primary" />
          <h2 className="font-display text-lg font-semibold tracking-tight">Projects</h2>
        </div>
        {loading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="space-y-2 rounded-xl border bg-card p-3">
                <Skeleton className="aspect-video w-full rounded-lg" />
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            ))}
          </div>
        ) : suggestions.length === 0 ? (
          <NothingHere title="Nothing here" description="No projects found for the selected filters. Try clearing filters or picking another year." />
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {suggestions.map((suggestion) => (
              <div
                key={suggestion._id}
                role="button"
                tabIndex={0}
                onClick={() => handleclick(suggestion._id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleclick(suggestion._id);
                  }
                }}
                className="card-lift min-w-0 cursor-pointer rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ProjectCard projinfo={suggestion} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default Graph;
