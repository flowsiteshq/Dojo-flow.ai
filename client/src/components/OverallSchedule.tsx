import { useState, useMemo, useRef } from 'react';
import { classDays, readClassTimes } from './classScheduleModel';
import { Button } from '@/components/ui/button';
import { Printer, Download, QrCode } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

// Program color mapping (muted, accessible colors)
const PROGRAM_COLORS: Record<string, { bg: string; border: string; text: string; darkBg: string; darkBorder: string; darkText: string; printBg: string }> = {
  'Kids Karate': { bg: 'bg-blue-100', border: 'border-blue-300', text: 'text-blue-800', darkBg: 'bg-blue-900/40', darkBorder: 'border-blue-700/50', darkText: 'text-blue-200', printBg: '#dbeafe' },
  'Little Dragons': { bg: 'bg-purple-100', border: 'border-purple-300', text: 'text-purple-800', darkBg: 'bg-purple-900/40', darkBorder: 'border-purple-700/50', darkText: 'text-purple-200', printBg: '#f3e8ff' },
  'Teen Kickboxing': { bg: 'bg-orange-100', border: 'border-orange-300', text: 'text-orange-800', darkBg: 'bg-orange-900/40', darkBorder: 'border-orange-700/50', darkText: 'text-orange-200', printBg: '#ffedd5' },
  'Adult Karate': { bg: 'bg-green-100', border: 'border-green-300', text: 'text-green-800', darkBg: 'bg-green-900/40', darkBorder: 'border-green-700/50', darkText: 'text-green-200', printBg: '#dcfce7' },
  'Adult Jiu-Jitsu': { bg: 'bg-red-100', border: 'border-red-300', text: 'text-red-800', darkBg: 'bg-red-900/40', darkBorder: 'border-red-700/50', darkText: 'text-red-200', printBg: '#fee2e2' },
  'Adult Muay Thai': { bg: 'bg-amber-100', border: 'border-amber-300', text: 'text-amber-800', darkBg: 'bg-amber-900/40', darkBorder: 'border-amber-700/50', darkText: 'text-amber-200', printBg: '#fef3c7' },
  'Kickboxing': { bg: 'bg-rose-100', border: 'border-rose-300', text: 'text-rose-800', darkBg: 'bg-rose-900/40', darkBorder: 'border-rose-700/50', darkText: 'text-rose-200', printBg: '#ffe4e6' },
  'default': { bg: 'bg-gray-100', border: 'border-gray-300', text: 'text-gray-800', darkBg: 'bg-gray-800/40', darkBorder: 'border-gray-600/50', darkText: 'text-gray-200', printBg: '#f3f4f6' },
};

// Days of the week
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const FULL_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// Time slots configuration
const WEEKDAY_START = 15; // 3:00 PM
const WEEKDAY_END = 21;   // 9:00 PM
const WEEKEND_START = 8;  // 8:00 AM
const WEEKEND_END = 21;   // 9:00 PM (extended to match weekday hours)

interface ClassItem {
  id: number;
  name: string;
  type?: string | null;
  level?: string | null;
  instructor?: string | null;
  instructorId?: number | null;
  instructorAvatar?: string | null;
  dayOfWeek?: string | null; // Database field
  day_of_week?: string | null; // Legacy support
  schedule?: string | null;
  startTime?: string | null; // Database field
  start_time?: string | null; // Legacy support
  endTime?: string | null; // Database field
  end_time?: string | null; // Legacy support
  time?: string | null; // Formatted time like "4:30 PM - 5:00 PM"
  room?: string | null;
  capacity?: number | null;
  enrolled?: number | null;
  program?: string | null;
  createdAt?: string | null;
}

interface DojoSettings {
  businessName?: string | null;
  schoolName?: string | null;
  logoSquare?: string | null;
  logoHorizontal?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  state?: string | null;
  zipCode?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  website?: string | null;
}

interface OverallScheduleProps {
  classes: ClassItem[];
  isDark: boolean;
  onClassClick: (classItem: ClassItem) => void;
  dojoSettings?: DojoSettings;
}

// Helper to convert time string to minutes from midnight
const timeToMinutes = (time: string): number => {
  if (!time) return 0;
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

// Helper to parse formatted time like "4:30 PM" to 24h format "16:30"
const parseFormattedTime = (timeStr: string): string => {
  if (!timeStr) return '';
  const match = timeStr.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!match) return '';
  let hours = parseInt(match[1]);
  const minutes = match[2];
  const period = match[3].toUpperCase();
  if (period === 'PM' && hours !== 12) hours += 12;
  if (period === 'AM' && hours === 12) hours = 0;
  return `${hours.toString().padStart(2, '0')}:${minutes}`;
};

// Helper to extract start and end times from formatted time string
const parseTimeRange = (timeStr: string): { start: string; end: string } => {
  if (!timeStr) return { start: '', end: '' };
  const parts = timeStr.split(/\s*-\s*/);
  if (parts.length !== 2) return { start: '', end: '' };
  return {
    start: parseFormattedTime(parts[0].trim()),
    end: parseFormattedTime(parts[1].trim())
  };
};

// Helper to format time for display
const formatTime = (hour: number): string => {
  const ampm = hour >= 12 ? 'PM' : 'AM';
  const h = hour % 12 || 12;
  return `${h}:00 ${ampm}`;
};

// Helper to format time string
const formatTimeStr = (time: string): string => {
  if (!time) return '';
  const [hours, minutes] = time.split(':');
  const h = parseInt(hours);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 || 12;
  return `${hour12}:${minutes} ${ampm}`;
};

export default function OverallSchedule({ 
  classes, 
  isDark, 
  onClassClick,
  dojoSettings
}: OverallScheduleProps) {
  const printRef = useRef<HTMLDivElement>(null);
  const [hoveredClass, setHoveredClass] = useState<number | null>(null);

  // Get dojo info from settings
  const dojoName = dojoSettings?.businessName || dojoSettings?.schoolName || 'DojoFlow';
  const dojoLogo = dojoSettings?.logoHorizontal || dojoSettings?.logoSquare;
  const dojoAddress = dojoSettings?.addressLine1 
    ? `${dojoSettings.addressLine1}${dojoSettings.city ? `, ${dojoSettings.city}` : ''}${dojoSettings.state ? `, ${dojoSettings.state}` : ''} ${dojoSettings.zipCode || ''}`
    : '';
  const dojoPhone = dojoSettings?.contactPhone || '';
  const dojoWebsite = dojoSettings?.website || '';

  // Use a shared full daily range and expand it for morning or late classes.
  const allTimeSlots = useMemo(() => {
    const times=classes.map(cls=>readClassTimes(cls));
    const starts=times.filter(t=>t.start).map(t=>Math.floor(timeToMinutes(t.start)/60));
    const ends=times.filter(t=>t.end).map(t=>Math.ceil(timeToMinutes(t.end)/60));
    const start=Math.min(8,...starts),end=Math.min(24,Math.max(21,...ends,...starts.map(h=>h+1)));
    return Array.from({length:end-start},(_,i)=>start+i);
  }, [classes]);
  const getTimeSlots = (_dayIndex:number) => allTimeSlots;
  const classesByDay = useMemo(() => {
    const grouped:Record<string,ClassItem[]>={};DAYS.forEach(day=>grouped[day]=[]);
    for(const cls of classes)for(const day of classDays(cls))grouped[day].push(cls);
    return grouped;
  },[classes]);

  // Get classes for a specific day and time slot
  const getClassesForSlot = (day: string, hour: number): ClassItem[] => {
    return classesByDay[day]?.filter(cls => {
      // Try startTime (camelCase) first, then start_time (snake_case), then parse from time field
      let startTime = cls.startTime || cls.start_time;
      if (!startTime && cls.time) {
        const parsed = parseTimeRange(cls.time);
        startTime = parsed.start;
      }
      if(!startTime)return false;
      const startMinutes = timeToMinutes(startTime);
      const startHour = Math.floor(startMinutes / 60);
      return startHour === hour;
    }) || [];
  };

  // Calculate class block height based on duration
  const getClassHeight = (cls: ClassItem): number => {
    let startTime = cls.startTime || cls.start_time;
    let endTime = cls.endTime || cls.end_time;
    
    // Parse from time field if not available
    if ((!startTime || !endTime) && cls.time) {
      const parsed = parseTimeRange(cls.time);
      startTime = startTime || parsed.start;
      endTime = endTime || parsed.end;
    }
    
    const startMinutes = timeToMinutes(startTime || '');
    const endMinutes = timeToMinutes(endTime || '');
    const durationMinutes = endMinutes - startMinutes;
    // Each hour slot is 60px, so each minute is 1px
    return Math.max(durationMinutes, 30); // Minimum 30px height
  };

  // Get color for a program
  const getColor = (program: string | null | undefined) => {
    const key = program || 'default';
    return PROGRAM_COLORS[key] || PROGRAM_COLORS['default'];
  };

  // Handle print
  const handlePrint = () => {
    window.print();
  };

  // Handle PDF download
  const handleDownloadPDF = async () => {
    if (!printRef.current) return;
    
    try {
      // Create a temporary style element to override all OKLAB colors with RGB
      const tempStyle = document.createElement('style');
      tempStyle.id = 'pdf-export-override';
      tempStyle.textContent = `
        .pdf-export-temp * {
          background-color: rgb(255, 255, 255) !important;
          color: rgb(0, 0, 0) !important;
          border-color: rgb(229, 231, 235) !important;
        }
        .pdf-export-temp h1,
        .pdf-export-temp .text-3xl {
          color: rgb(0, 0, 0) !important;
        }
        .pdf-export-temp .text-lg,
        .pdf-export-temp .text-base,
        .pdf-export-temp .text-sm {
          color: rgb(75, 85, 99) !important;
        }
        .pdf-export-temp .text-blue-600 {
          color: rgb(37, 99, 235) !important;
        }
        .pdf-export-temp .text-gray-500 {
          color: rgb(107, 114, 128) !important;
        }
        .pdf-export-temp .text-gray-600 {
          color: rgb(75, 85, 99) !important;
        }
        .pdf-export-temp .text-gray-700 {
          color: rgb(55, 65, 81) !important;
        }
        .pdf-export-temp .bg-gray-50,
        .pdf-export-temp .bg-gray-100 {
          background-color: rgb(249, 250, 251) !important;
        }
        .pdf-export-temp .border-gray-200 {
          border-color: rgb(229, 231, 235) !important;
        }
        .pdf-export-temp .border-gray-300 {
          border-color: rgb(209, 213, 219) !important;
        }
        .pdf-export-temp button {
          background-color: var(--print-bg, rgb(243, 244, 246)) !important;
          border-width: 1px !important;
          border-color: rgb(209, 213, 219) !important;
        }
        .pdf-export-temp button > div {
          color: rgb(31, 41, 55) !important;
        }
      `;
      document.head.appendChild(tempStyle);
      
      // Clone the element and add the override class
      const clone = printRef.current.cloneNode(true) as HTMLElement;
      clone.classList.add('pdf-export-temp');
      document.body.appendChild(clone);
      clone.style.position = 'absolute';
      clone.style.left = '-9999px';
      clone.style.top = '0';
      
      // Wait for styles to apply
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Capture the cloned element as canvas
      const canvas = await html2canvas(clone, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: '#ffffff',
        imageTimeout: 0,
        removeContainer: true
      });
      
      // Clean up
      document.body.removeChild(clone);
      document.head.removeChild(tempStyle);
      
      // Calculate PDF dimensions (A4 landscape)
      const imgWidth = 297; // A4 width in mm (landscape)
      const imgHeight = (canvas.height * imgWidth) / canvas.width;
      
      // Create PDF
      const pdf = new jsPDF({
        orientation: imgHeight > 210 ? 'portrait' : 'landscape',
        unit: 'mm',
        format: 'a4'
      });
      
      // Add image to PDF
      const imgData = canvas.toDataURL('image/png');
      pdf.addImage(imgData, 'PNG', 0, 0, imgWidth, imgHeight);
      
      // Download
      const fileName = `${dojoName.replace(/\s+/g, '_')}_Schedule_${new Date().toISOString().split('T')[0]}.pdf`;
      pdf.save(fileName);
    } catch (error) {
      console.error('Error generating PDF:', error);
      console.error('Error details:', error instanceof Error ? error.message : String(error));
      alert(`Failed to generate PDF: ${error instanceof Error ? error.message : 'Unknown error'}. Please try again.`);
    }
  };

  // Get current week date range
  const getWeekRange = () => {
    const now = new Date();
    const dayOfWeek = now.getDay();
    const monday = new Date(now);
    monday.setDate(now.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1));
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    
    const formatDate = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return `${formatDate(monday)} - ${formatDate(sunday)}, ${now.getFullYear()}`;
  };

  // Get season name
  const getSeasonName = () => {
    const month = new Date().getMonth();
    if (month >= 2 && month <= 4) return 'Spring';
    if (month >= 5 && month <= 7) return 'Summer';
    if (month >= 8 && month <= 10) return 'Fall';
    return 'Winter';
  };

  return (
    <TooltipProvider>
      <div className={`rounded-2xl border mb-6 overflow-hidden ${isDark ? 'bg-[#0a0a0b] border-white/10' : 'bg-card border-border'}`}>
        {/* Screen Header (hidden on print) */}
        <div className={`px-6 py-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-4 print:hidden ${isDark ? 'border-white/10' : 'border-border'}`}>
          <div>
            <h2 className="text-xl font-semibold">Overall Schedule</h2>
            <p className={`text-sm ${isDark ? 'text-white/50' : 'text-muted-foreground'}`}>
              Click a class to edit. Print-friendly.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handlePrint}
              className="gap-2"
            >
              <Printer className="h-4 w-4" />
              Print Schedule
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleDownloadPDF}
              className="gap-2 bg-green-600 hover:bg-green-700 text-white border-green-600"
            >
              <Download className="h-4 w-4" />
              Download PDF
            </Button>
          </div>
        </div>

        {/* CSS Override for OKLAB colors (html2canvas doesn't support OKLAB) */}
        <style>{`
          /* Base PDF styling - only apply white background for print */
          @media print {
            .print-schedule {
              background-color: rgb(255, 255, 255) !important;
              padding: 20px !important;
            }
          }
          
          /* Header styling */
          .print-schedule h1,
          .print-schedule .text-3xl {
            color: rgb(0, 0, 0) !important;
          }
          
          .print-schedule .text-lg,
          .print-schedule .text-base,
          .print-schedule .text-sm {
            color: rgb(75, 85, 99) !important;
          }
          
          .print-schedule .text-blue-600 {
            color: rgb(37, 99, 235) !important;
          }
          
          /* Grid styling */
          .print-schedule .border-gray-300 {
            border-color: rgb(209, 213, 219) !important;
          }
          
          .print-schedule .border-gray-200 {
            border-color: rgb(229, 231, 235) !important;
          }
          
          .print-schedule .bg-gray-100,
          .print-schedule .bg-gray-50 {
            background-color: rgb(249, 250, 251) !important;
          }
          
          .print-schedule .text-gray-600 {
            color: rgb(75, 85, 99) !important;
          }
          
          .print-schedule .text-gray-700 {
            color: rgb(55, 65, 81) !important;
          }
          
          .print-schedule .text-gray-500 {
            color: rgb(107, 114, 128) !important;
          }
          
          /* Class card colors - use printBg variable */
          .print-schedule button {
            background-color: var(--print-bg) !important;
            border-width: 1px !important;
            border-color: rgb(209, 213, 219) !important;
          }
          
          .print-schedule button > div {
            color: rgb(31, 41, 55) !important;
          }
        `}</style>
        
        {/* Schedule Grid - Printable Area */}
        <div ref={printRef} className={`print-schedule ${isDark ? 'bg-[#0a0a0b]' : 'bg-white'}`}>
          {/* Print Header with Branding (hidden on screen, shown on print) */}
          <div className="hidden print:block print:mb-8 print:pb-6 print:border-b-2 print:border-gray-300">
            <div className="flex items-start justify-between">
              {/* Left: Logo and School Name */}
              <div className="flex items-center gap-4">
                {dojoLogo ? (
                  <img src={dojoLogo} alt={dojoName} className="h-24 w-auto object-contain" />
                ) : (
                  <div className="h-24 w-24 bg-gray-200 rounded-lg flex items-center justify-center text-gray-500 text-sm font-medium">
                    Logo
                  </div>
                )}
                <div>
                  <h1 className="text-3xl font-bold text-black mb-2">{dojoName}</h1>
                  <p className="text-lg text-gray-600 font-medium">Class Schedule</p>
                </div>
              </div>
              
              {/* Right: Contact Information and QR Code */}
              <div className="flex items-start gap-6">
                {/* Contact Details */}
                <div className="text-right space-y-1.5">
                  {dojoPhone && (
                    <div className="flex items-center justify-end gap-2">
                      <span className="text-sm text-gray-500 font-medium">Phone:</span>
                      <span className="text-base font-semibold text-black">{dojoPhone}</span>
                    </div>
                  )}
                  {dojoWebsite && (
                    <div className="flex items-center justify-end gap-2">
                      <span className="text-sm text-gray-500 font-medium">Website:</span>
                      <span className="text-base font-semibold text-blue-600">{dojoWebsite.replace(/^https?:\/\//, '')}</span>
                    </div>
                  )}
                  {dojoSettings?.contactEmail && (
                    <div className="flex items-center justify-end gap-2">
                      <span className="text-sm text-gray-500 font-medium">Email:</span>
                      <span className="text-base font-semibold text-black">{dojoSettings.contactEmail}</span>
                    </div>
                  )}
                </div>
                
                {/* QR Code */}
                {dojoWebsite && (
                  <div className="flex flex-col items-center">
                    <QRCodeSVG 
                      value={dojoWebsite} 
                      size={90}
                      level="M"
                      includeMargin={false}
                    />
                    <p className="text-[10px] text-gray-500 mt-1.5 font-medium">Scan to visit</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Grid Container */}
          <div className={`overflow-x-auto print:overflow-visible ${isDark ? 'bg-[#0a0a0b]' : 'bg-white'}`}>
            <div className="min-w-[900px] print:min-w-0 print:w-full">
              {/* Day Headers */}
              <div className={`grid grid-cols-8 border-b ${isDark ? 'border-white/10' : 'border-border'} print:border-gray-300`}>
                <div className={`p-3 text-center text-sm font-medium ${isDark ? 'text-white/40 bg-[#18181a]' : 'text-muted-foreground bg-muted/30'} print:bg-gray-100 print:text-gray-700`}>
                  Time
                </div>
                {DAYS.map((day, idx) => (
                  <div 
                    key={day} 
                    className={`p-3 text-center text-sm font-semibold ${isDark ? 'text-white bg-[#18181a] border-l border-white/10' : 'text-foreground border-l border-border'} print:border-gray-300 print:text-black print:bg-gray-50`}
                  >
                    <span className="hidden sm:inline print:inline">{FULL_DAYS[idx]}</span>
                    <span className="sm:hidden print:hidden">{day}</span>
                  </div>
                ))}
              </div>

              {/* Time Rows */}
              {allTimeSlots.map((hour, rowIdx) => (
                <div 
                  key={hour} 
                  className={`grid grid-cols-8 border-b ${isDark ? 'border-white/5' : 'border-border/50'} print:border-gray-200 ${rowIdx % 2 === 0 ? 'print:bg-gray-50/50' : ''}`}
                  style={{ minHeight: '50px' }}
                >
                  {/* Time Label */}
                  <div className={`p-2 text-xs font-medium flex items-start justify-center ${isDark ? 'text-white/40 bg-[#18181a]' : 'text-muted-foreground bg-muted/20'} print:bg-transparent print:text-gray-600`}>
                    {formatTime(hour)}
                  </div>
                  
                  {/* Day Columns */}
                  {DAYS.map((day, dayIdx) => {
                    const daySlots = getTimeSlots(dayIdx);
                    const isActiveSlot = daySlots.includes(hour);
                    const slotClasses = getClassesForSlot(day, hour);
                    
                    return (
                      <div 
                        key={`${day}-${hour}`} 
                        className={`relative border-l p-1 ${
                          isDark 
                            ? 'border-white/5 bg-[#0a0a0b]' 
                            : 'border-border/30'
                        } print:border-gray-200 ${!isActiveSlot ? (isDark ? 'bg-[#18181a]/30' : 'bg-muted/10') : ''} print:bg-transparent`}
                      >
                        {slotClasses.map((cls, idx) => {
                          const colors = getColor(cls.type || cls.program);
                          const height = getClassHeight(cls);
                          
                          return (
                            <Tooltip key={cls.id}>
                              <TooltipTrigger asChild>
                                <button
                                  onClick={() => onClassClick(cls)}
                                  onMouseEnter={() => setHoveredClass(cls.id)}
                                  onMouseLeave={() => setHoveredClass(null)}
                                  className={`
                                    w-full text-left rounded-md p-1.5 mb-1 border transition-all duration-150 print:rounded-sm
                                    ${isDark 
                                      ? `${colors.darkBg} ${colors.darkBorder} ${colors.darkText}` 
                                      : `${colors.bg} ${colors.border} ${colors.text}`
                                    }
                                    ${hoveredClass === cls.id ? 'ring-2 ring-primary ring-offset-1 scale-[1.02]' : ''}
                                  `}
                                  style={{ 
                                    height: `${Math.min(height, 48)}px`,
                                    marginLeft: idx > 0 ? `${idx * 4}px` : 0,
                                    zIndex: idx + 1,
                                    // Print-specific background color
                                    ['--print-bg' as any]: colors.printBg,
                                  }}
                                >
                                  <div className="text-[10px] font-semibold truncate leading-tight print:text-[9px]">
                                    {cls.name}
                                  </div>
                                  <div className="text-[9px] opacity-80 truncate print:text-[8px]">
                                    {cls.instructor || 'TBA'}
                                  </div>
                                  {cls.room && (
                                    <div className="text-[8px] opacity-60 truncate print:hidden">
                                      {cls.room}
                                    </div>
                                  )}
                                </button>
                              </TooltipTrigger>
                              <TooltipContent 
                                side="right" 
                                className={`max-w-xs print:hidden ${isDark ? 'bg-[#1a1a1c] border-white/10' : ''}`}
                              >
                                <div className="space-y-1">
                                  <p className="font-semibold">{cls.name}</p>
                                  <p className="text-xs opacity-80">
                                    {cls.time || `${formatTimeStr(cls.start_time || '')} - ${formatTimeStr(cls.end_time || '')}`}
                                  </p>
                                  <p className="text-xs">
                                    <span className="opacity-60">Instructor:</span> {cls.instructor || 'Not assigned'}
                                  </p>
                                  {cls.room && (
                                    <p className="text-xs">
                                      <span className="opacity-60">Room:</span> {cls.room}
                                    </p>
                                  )}
                                  {cls.capacity && (
                                    <p className="text-xs">
                                      <span className="opacity-60">Capacity:</span> {cls.enrolled || 0}/{cls.capacity}
                                    </p>
                                  )}
                                  <p className="text-[10px] text-primary mt-2">Click to edit</p>
                                </div>
                              </TooltipContent>
                            </Tooltip>
                          );
                        })}
                        
                        {/* Show "+N more" if too many classes */}
                        {slotClasses.length > 2 && (
                          <div className={`text-[10px] text-center ${isDark ? 'text-white/40' : 'text-muted-foreground'} print:text-gray-500`}>
                            +{slotClasses.length - 2} more
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          {/* Legend (shown on both screen and print) */}
          <div className={`px-6 py-3 border-t flex flex-wrap gap-3 ${isDark ? 'border-white/10' : 'border-border'} print:border-gray-300 print:py-2 print:px-4`}>
            <span className={`text-xs font-medium ${isDark ? 'text-white/40' : 'text-muted-foreground'} print:text-gray-600`}>Programs:</span>
            {Object.entries(PROGRAM_COLORS).filter(([key]) => key !== 'default').slice(0, 6).map(([program, colors]) => (
              <div key={program} className="flex items-center gap-1.5">
                <div 
                  className={`w-3 h-3 rounded ${isDark ? colors.darkBg : colors.bg} ${isDark ? colors.darkBorder : colors.border} border print:border-gray-400`}
                  style={{ ['--print-bg' as any]: colors.printBg }}
                />
                <span className={`text-xs ${isDark ? 'text-white/60' : 'text-muted-foreground'} print:text-gray-700`}>{program}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Print styles are in index.css */}
    </TooltipProvider>
  );
}
