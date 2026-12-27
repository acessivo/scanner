import { describe, expect, it } from 'vitest';

import { detectLanguage, primaryLanguage } from './language.js';

const SAMPLES: Record<string, string> = {
  en: 'The library is open every day of the week, and you can borrow books for up to three weeks. Ask at the desk if you have any questions about your card or the opening hours.',
  pt: 'A biblioteca está aberta todos os dias da semana, e pode requisitar livros por um período de três semanas. Pergunte no balcão se tiver dúvidas sobre o seu cartão ou sobre os horários.',
  es: 'La biblioteca está abierta todos los días de la semana, y puede pedir libros prestados durante tres semanas. Pregunte en el mostrador si tiene dudas sobre su tarjeta o los horarios.',
  fr: "La bibliothèque est ouverte tous les jours de la semaine, et vous pouvez emprunter des livres pour trois semaines. Demandez à l'accueil si vous avez des questions sur votre carte ou les horaires.",
  de: 'Die Bibliothek ist jeden Tag der Woche geöffnet, und Sie können Bücher für bis zu drei Wochen ausleihen. Fragen Sie an der Theke, wenn Sie Fragen zu Ihrem Ausweis oder den Öffnungszeiten haben.',
  it: 'La biblioteca è aperta tutti i giorni della settimana, e si possono prendere in prestito libri per tre settimane. Chiedi al banco se hai domande sulla tua tessera o sugli orari di apertura della sede.',
  nl: 'De bibliotheek is elke dag van de week open, en u kunt boeken voor drie weken lenen. Vraag het aan de balie als u vragen heeft over uw pas of over de openingstijden van het gebouw.',
};

describe('detectLanguage', () => {
  it.each(Object.entries(SAMPLES))('recognises %s', (lang, text) => {
    expect(detectLanguage(text)).toBe(lang);
  });

  it('does not judge short passages, names or lists', () => {
    expect(detectLanguage('Welcome to our site')).toBeUndefined();
    expect(
      detectLanguage(
        'Lisbon Porto Braga Coimbra Faro Aveiro Evora Leiria Viseu Setubal Funchal Guarda Beja Tomar Sintra Cascais Amadora Almada Seixal Barreiro Odivelas',
      ),
    ).toBeUndefined();
  });

  it('reads the primary subtag', () => {
    expect(primaryLanguage('pt-PT')).toBe('pt');
    expect(primaryLanguage('EN')).toBe('en');
  });
});
