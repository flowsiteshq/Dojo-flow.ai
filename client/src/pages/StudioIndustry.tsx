import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { PublicFrame, signupPath } from "./PublicFrame";

const industries = {
  schools: {
    label: "Martial arts schools",
    title: "Follow every student from trial to promotion.",
    photo: "/instructor-teaching.jpeg",
    alt: "Martial arts instruction at a dojo",
    summary:
      "Keep new inquiries, class attendance and belt ranks together so instructors can see who needs attention before the next class.",
    workflow: [
      [
        "Before the first visit",
        "Record a family’s inquiry in Leads. Add a note about the student’s age group, interests and preferred class time, then set a follow-up.",
      ],
      [
        "At check-in",
        "Find the class and check the student in. Use the roster to review rank and attendance before pairing students.",
      ],
      [
        "Between belt tests",
        "Review a student’s attendance history and current rank with the coaching team before deciding who’s ready to test.",
      ],
    ],
  },
  fitness: {
    label: "Fitness facilities",
    title: "Plan the floor before the doors open.",
    photo: "/fitness-coach-class.jpeg",
    alt: "Coach leading a group workout",
    summary:
      "Plan equipment layouts in Floor Studio, organize group sessions and see which members have been coming back.",
    workflow: [
      [
        "Set up the training floor",
        "Enter the room dimensions, arrange training stations and inspect spacing from above or in 3D. Check clearances in person before class.",
      ],
      [
        "Build the schedule",
        "Create a class, set a time and assign an instructor. Check enrollment against the room you’ll be using.",
      ],
      [
        "Follow up after class",
        "Review check-ins alongside member records to find people who missed training. Ask Kai to help draft a personal invitation back.",
      ],
    ],
  },
  studios: {
    label: "Yoga & dance studios",
    title: "Make room for every class.",
    photo: "/yoga-studio-interior.jpg",
    alt: "A studio prepared for a yoga class",
    summary:
      "Bring instructors, class schedules and student records into one place, whether you teach a morning flow or an evening rehearsal.",
    workflow: [
      [
        "Organize your programs",
        "Group classes by style or level, then add times and instructors so the front desk can help a new student choose a session.",
      ],
      [
        "Prepare the room",
        "Use Floor Studio to sketch mat positions and compare layouts for different class sizes. Confirm spacing in the room.",
      ],
      [
        "Keep in touch",
        "Review attendance and notes before following up with a student. Ask Kai to draft a message that reflects the class they tried.",
      ],
    ],
  },
};

type Industry = keyof typeof industries;

export function IndustryLinks({ except }: { except?: Industry }) {
  return (
    <section className="dfw-width dfw-section" id="industries">
      <h2>
        {except ? "Explore other spaces" : "What kind of space do you run?"}
      </h2>
      <div className="dfw-industries">
        {Object.entries(industries)
          .filter(([key]) => key !== except)
          .map(([key, item]) => (
            <Link to={"/" + key} key={key}>
              <img src={item.photo} loading="lazy" alt="" />
              <span>
                {item.label}
                <ArrowRight size={22} />
              </span>
            </Link>
          ))}
      </div>
    </section>
  );
}

export default function StudioIndustry({ kind }: { kind: Industry }) {
  const current = industries[kind];
  return (
    <PublicFrame title={current.label}>
      <section className="dfw-width dfw-industry">
        <div>
          <p className="dfw-kicker">{current.label}</p>
          <h1>{current.title}</h1>
          <p className="dfw-intro">{current.summary}</p>
          <div className="dfw-actions">
            <Link to={signupPath} className="dfw-btn">
              Get started <ArrowRight size={17} />
            </Link>
            <Link to="/pricing" className="dfw-btn dfw-quiet">
              Compare plans
            </Link>
          </div>
        </div>
        <img src={current.photo} alt={current.alt} fetchPriority="high" />
      </section>
      <section className="dfw-strip">
        <div className="dfw-width dfw-section">
          <h2>A day with DojoFlow</h2>
          <div className="dfw-workflow">
            {current.workflow.map(([title, task]) => (
              <div key={title}>
                <h3>{title}</h3>
                <p>{task}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
      <IndustryLinks except={kind} />
    </PublicFrame>
  );
}
