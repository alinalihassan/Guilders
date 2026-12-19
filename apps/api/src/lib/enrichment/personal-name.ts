/** First names that are common around here. Not complete: it only has to catch most people. */
const FIRST_NAMES = new Set(
  `aad abdul adam adrian agnes ahmed aisha alan albert alejandro alessandro alex alexander alexandra
  alexandru ali alice alina alin amelia amy ana anastasia anca andre andrea andreas andreea andrei andrew
  andrzej angela anita ann anna anne annemarie anneke anouk anthony anton antonio aris arjan arjen arthur
  astrid ayse barbara bart bas beata ben benjamin bernard bernd bianca birgit bogdan bram brian bruno
  camille carla carlos carmen carolina caroline catalin catherine cecilia charlotte chiara chris christian
  christina christine christoph christopher claire claudia clara cornelia cornelis cosmin cristian cristina
  daan dan dana daniel daniela david dennis diana diego dirk dominik dorina eduard elena elisabeth elise ella
  ellen els emanuel emil emily emma eric erik esther eva evelien fabian fatima felix femke ferdinand filip
  finn florian floris francesca francesco frank frans frederik gabriel gabriela george gerard gerrit giovanni
  giulia giuseppe hannah hans harry hassan heather heike helen helena hendrik henk henry herman hugo ibrahim
  ilse ingrid ioana ion ionut irina iris isabel isabella ivan jaap jack jacob jacques james jan jane janneke
  jasper javier jean jennifer jens jeroen jessica jesse joan joao johan johannes john jonas jonathan joost
  jordi jorge jose joseph joris jolanda joyce juan judith julia julian julie jurgen karel karin karl katarzyna
  kate katharina kees kevin kim klaus koen krzysztof lars laura lauren laurens leon lisa lieke linda lotte
  louis louise luca lucas lucia lucy luis luuk lydia lidia maarten magdalena manon marc marco marcel maria marian mariana
  marie marieke marijke marina mario marius mark marleen marloes marta martijn martin martina mary mateusz
  matthias matthew max maxime melissa merel michael michal michel michelle miguel mihaela mihai mike mirela
  mohamed mohammed monica monika monique muhammad mustafa nadia natalia natalie nathalie nick nicolas nicole
  niels nienke nina noah noor olga olivia oliver oscar otto paolo patricia patrick paul paula pedro peter petra
  philip pierre pieter piotr rachel radu rafael ralf raluca ramona raul rebecca remco rene renate richard rik rob
  robert roberto robin roel roland roman ronald roos roxana ruben rutger ruth ruud sabine sam samantha samuel
  sander sandra sanne sara sarah sebastian sem sergio silvia simon simona simone sofia sofie sonja sophia sophie
  stefan stefania stephan stephanie stephen steven sven suzanne sylvia tatiana teun thijs thomas tim timo tobias
  tom tomasz tudor ursula valentin valentina vasile vera veronica victor victoria viktor vincent vlad walter
  wei wendy werner wilhelm willem william wim wouter xavier yasmin yusuf yvonne zoe`.split(/\s+/),
);
const TITLE = /^(mw|hr|dhr|mevr|mr|mrs|ms|herr|frau|fam|familie|dl|dna)\b\.?\s/i;
/** "J. de Vries", "JP Smit" and "A B Jansen". */
const INITIALS = /^(?:\p{Lu}\.\s?)+\s?\p{L}|^\p{Lu}{1,2}(?:\s\p{Lu})*\s\p{L}{2,}/u;
const BUSINESS =
  /\b(b\.?v\.?|n\.?v\.?|v\.?o\.?f|gmbh|ltd|limited|llc|inc|srl|sa|s\.r\.l|shop|store|stores|restaurant|cafe|café|bar|hotel|bakery|market|foods?|studio|salon|company|co)\b/i;

/** Whether this is likely someone, not a shop. Meant to be wrong on the careful side. */
export function looksPersonal(name: string, ownerName: string | null): boolean {
  if (TITLE.test(name) || INITIALS.test(name)) return true;
  const words = name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter(Boolean);
  const owner = (ownerName ?? "").toLowerCase().split(/\s+/);
  if (words.some((word) => word.length >= 3 && owner.includes(word))) return true;
  if (BUSINESS.test(name)) return false;
  return words.length <= 5 && FIRST_NAMES.has(words[0] ?? "");
}
