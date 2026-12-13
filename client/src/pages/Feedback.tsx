import { Link } from "react-router-dom";
import { ArrowRight, MessageCircle } from "lucide-react";
import "@/components/GrowthWorkspace.css";
export default function Feedback() {
  return (
    <main className="gf gf-public" data-growth="light">
      <section className="gf-card gf-paper">
        <span className="gf-brand">
          <MessageCircle size={21} />
          DojoFlow
        </span>
        <h1>Tell your school what you think</h1>
        <p>
          Share feedback directly with your school team through the member inbox. Sign in to keep the conversation
          private and see their reply.
        </p>
        <Link className="gf-btn gf-primary" to="/student-messages?subject=Feedback">
          Write feedback
          <ArrowRight size={17} />
        </Link>
        <p>Visiting for the first time? The front desk can help you reach the right instructor.</p>
        <Link className="gf-more" to="/">
          Return home
        </Link>
      </section>
    </main>
  );
}
