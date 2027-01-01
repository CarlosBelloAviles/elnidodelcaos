const OffersSection = () => {
  return (
    <section id="ofertas" className="mx-auto my-12 w-full max-w-[1000px] px-5 sm:px-8">
      <div className="mb-6 flex items-center justify-center gap-3">
        <span className="h-px w-[35px] bg-gradient-to-r from-transparent via-[#b8944a] to-transparent sm:w-[80px]" />
        <h2 className="my-2 font-serif text-[2rem] font-medium tracking-[4px] text-[#f4df9b] [text-shadow:0_0_10px_rgba(218,174,65,0.25)] sm:text-[2.5rem]">
          OFERTAS
        </h2>
        <span className="h-px w-[35px] bg-gradient-to-r from-transparent via-[#b8944a] to-transparent sm:w-[80px]" />
      </div>
    </section>
  );
};

export default OffersSection;
