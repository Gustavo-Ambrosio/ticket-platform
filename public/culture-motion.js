if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const reveal = new IntersectionObserver((entries, observer) => {
    for (const {target, isIntersecting} of entries) {
      if (!isIntersecting) continue;
      target.classList.add('culture-enter');
      observer.unobserve(target);
    }
  }, {threshold: 0.15});

  document.querySelectorAll('.event-art, .event-info, .about, .edition, .gallery, .social-card')
    .forEach(element => reveal.observe(element));
}
