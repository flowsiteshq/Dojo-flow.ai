import { Link } from "react-router-dom";
import {
  ArrowRight,
  Sparkles,
  Users,
  Calendar,
  CreditCard,
  Brain,
} from "lucide-react";
import { PublicFrame, signupPath } from "./PublicFrame";
import { IndustryLinks } from "./StudioIndustry";
import "./PublicLandingPremium.css";

export default function PublicLanding() {
  return (
    <PublicFrame title="Management software for schools, gyms and studios">
      <div className="df-landing">
        <section className="df-premium-hero">
          <div className="df-hero-inner">
            <div className="df-hero-copy">
              <div className="df-eyebrow">
                <span className="df-kai-dot">
                  <Sparkles size={14} />
                </span>{" "}
                Meet Kai, your AI studio assistant
              </div>
              <h1>
                More time to teach.
                <br />
                <span>More room to grow.</span>
              </h1>
              <p className="df-hero-subtitle">
                Manage inquiries, class schedules and attendance for your
                martial arts school, gym or studio. Ask Kai for help drafting
                the next follow-up.
              </p>
              <div className="dfw-actions">
                <Link to={signupPath} className="dfw-btn">
                  Create your account <ArrowRight size={17} />
                </Link>
                <a href="#industries" className="dfw-btn dfw-quiet">
                  Explore industries
                </a>
              </div>
            </div>
            <div
              className="df-hero-visual"
              aria-label="DojoFlow studio management concept"
            >
              <div className="df-visual-primary">
                <img
                  src="/industry-martial-arts.jpg"
                  alt="Martial arts training in a dojo"
                  fetchPriority="high"
                />
                <div className="df-photo-tag">
                  <span /> MARTIAL ARTS
                </div>
              </div>
              <div className="df-visual-secondary">
                <img
                  src="/industry-gymnastics.jpg"
                  alt="Gymnastics athlete training"
                  loading="eager"
                />
              </div>
              <div className="df-visual-tertiary">
                <img
                  src="/industry-fitness.jpg"
                  alt="Fitness studio members training"
                  loading="eager"
                />
              </div>
              <div className="df-preview">
                <div className="df-preview-top">
                  <img src="/logo-dark.png" alt="DojoFlow" />
                  <span className="df-preview-status">
                    <i /> Example dashboard
                  </span>
                </div>
                <div className="df-preview-content">
                  <div className="df-preview-title">
                    Your studio at a glance <span>Today</span>
                  </div>
                  <div className="df-preview-metrics">
                    <div>
                      <Users size={15} />
                      <small>Students</small>
                      <strong>248</strong>
                    </div>
                    <div>
                      <Calendar size={15} />
                      <small>Classes</small>
                      <strong>12</strong>
                    </div>
                    <div>
                      <CreditCard size={15} />
                      <small>Revenue</small>
                      <strong>$18.4k</strong>
                    </div>
                  </div>
                  <div className="df-preview-bottom">
                    <div className="df-preview-ai">
                      <Brain size={18} />
                    </div>
                    <div>
                      <b>Kai is ready to help</b>
                      <small>Draft a welcome note for a new student.</small>
                    </div>
                    <ArrowRight size={15} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <IndustryLinks />
        <section className="dfw-strip" id="features">
          <div className="dfw-width dfw-section">
            <h2>From first inquiry to a regular on the mat</h2>
            <div className="dfw-workflow">
              <div>
                <h3>Follow the conversation</h3>
                <p>
                  Use Lead Orbit to spot inquiries that need a response. Open a
                  lead to review previous calls, messages and notes.
                </p>
              </div>
              <div>
                <h3>Plan a class</h3>
                <p>
                  Choose an instructor and set a time. Switch between 2D and 3D
                  in Floor Studio to see how equipment fits in the room.
                </p>
              </div>
              <div>
                <h3>Notice a missed class</h3>
                <p>
                  Review check-ins in the student roster and ask Kai to draft a
                  personal note for someone you haven’t seen in a while.
                </p>
              </div>
            </div>
            <div className="dfw-actions" id="pricing">
              <Link className="dfw-btn" to="/pricing">
                Compare plans <ArrowRight size={17} />
              </Link>
              <a
                className="dfw-btn dfw-quiet"
                href="mailto:sales@dojoflow.com?subject=DojoFlow%20demo"
              >
                Request a demo by email
              </a>
            </div>
          </div>
        </section>
      </div>
    </PublicFrame>
  );
}
