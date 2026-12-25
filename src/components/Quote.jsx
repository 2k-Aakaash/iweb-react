import { useState, useEffect } from 'react';
import { getMotivationalPhrase } from '../libs/quote';
import { greetingFor, useSeasonal } from '../libs/seasonal';

// The motivational line and your name under the clock. A desktop item of its own, so it can
// be moved or removed (Edit Widgets) like the search bar. On a seasonal experience's own days,
// its greeting takes the line ("Merry Christmas, Alex!" on 25 December, while Christmas is on).
export default function Quote({ customName }) {
  const [quote, setQuote] = useState(getMotivationalPhrase);
  const greeting = greetingFor(useSeasonal());

  useEffect(() => {
    const timer = setInterval(() => {
      // A new phrase at midnight.
      const now = new Date();
      if (now.getHours() === 0 && now.getMinutes() === 0 && now.getSeconds() === 0) {
        setQuote(getMotivationalPhrase());
      }
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  return (
    <p className="name-intro type-animation animating">
      {/* The line is a flex row, which drops a space at the end of a span: a no-break space keeps it. */}
      <span id="quote">{greeting ? `${greeting}${customName ? ',\u00A0' : ''}` : quote}</span>
      <span id="custom-name">{customName || ''}</span>!
    </p>
  );
}
