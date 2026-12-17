if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const reveal = new IntersectionObserver((entries, observer) => {
    for (const {target, isIntersecting} of entries) {
      if (!isIntersecting) continue;
      target.classList.add('culture-enter');
      observer.unobserve(target);
    }
  }, {threshold: 0.15});

  document.querySelectorAll('.section-heading, .event-art, .about, .edition, .gallery .photo, .social-card, .faq h2')
    .forEach(element => reveal.observe(element));

  const poster = document.querySelector('.hero-poster');
  if (poster) {
    const ambient = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        target.classList.toggle('is-visible', isIntersecting);
      }
    });
    ambient.observe(poster);
  }
}
