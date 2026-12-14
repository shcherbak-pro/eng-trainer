// Never resolve a destination supplied by a bookmark. Replace only this entry.
if (location.pathname === '/eng-trainer/v3/' || location.pathname === '/eng-trainer/v3/index.html') {
  location.replace('/eng-trainer/' + location.search + location.hash);
}
