import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import SEO from "../Components/SEO";
import ServiceContact from "../Components/ServiceContact";
import { getOfferBySlug } from "../services/offers";

const renderInline = (value: string) =>
  value.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={index} className="font-semibold text-[#f1d98d]">{part.slice(2, -2)}</strong>
    ) : part
  );

const OfferDetail = () => {
  const { slug } = useParams();
  const { data, isPending, error } = useQuery({
    queryKey: ["offer", slug],
    queryFn: () => getOfferBySlug(slug!),
    enabled: !!slug,
  });

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [slug]);

  if (isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[linear-gradient(135deg,#10091c,#1b0d2b,#0d0815)]">
        <span className="loader" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[linear-gradient(135deg,#10091c,#1b0d2b,#0d0815)] px-5 text-center text-[#eee]">
        <div>
          <p className="mb-5">Esta oferta no está disponible.</p>
          <Link to="/" state={{ scrollTo: "ofertas" }} className="text-[#d4af37] underline">
            Volver a las ofertas
          </Link>
        </div>
      </div>
    );
  }

  const canonical = `https://elnidodelcaos.cl/ofertas/${data.slug}`;
  const description = data.summary || `${data.title} | El Nido del Caos`;
  const lines = data.description.split("\n");

  const renderLine = (line: string, index: number) => {
    const value = line.trim();
    if (!value) return <div key={index} className="h-3" />;
    if (value.startsWith("# ")) {
      return (
        <h2 key={index} className="mb-4 mt-8 text-center font-AbrilFatface text-[28px] text-[#d4af37] sm:text-[32px]">
          {value.slice(2)}
        </h2>
      );
    }
    if (value.startsWith("## ")) {
      return (
        <h2 key={index} className="mb-4 mt-8 font-AbrilFatface text-[23px] text-[#d4af37] sm:text-[27px]">
          {value.slice(3)}
        </h2>
      );
    }
    if (value.startsWith("• ") || value.startsWith("- ")) {
      return (
        <p key={index} className="mb-2 pl-4 text-[16px] leading-[1.7] text-[#d8d0df] sm:text-[17px]">
          <span className="mr-2 text-[#d4af37]">•</span>{renderInline(value.slice(2))}
        </p>
      );
    }
    return (
      <p key={index} className="mb-4 text-[16px] leading-[1.7] text-[#d8d0df] sm:text-[17px] md:text-[18px] md:leading-[1.8]">
        {renderInline(value)}
      </p>
    );
  };

  return (
    <>
      <SEO
        title={`${data.title} | El Nido del Caos`}
        description={description}
        canonical={canonical}
        image={data.image_url || "https://elnidodelcaos.cl/seo_nido.png"}
        structuredData={{
          "@context": "https://schema.org",
          "@type": "Offer",
          name: data.title,
          description,
          price: data.price,
          priceCurrency: data.currency,
          url: canonical,
          seller: { "@type": "Organization", name: "El Nido del Caos" },
        }}
      />

      <div className="flex flex-1 flex-col bg-[linear-gradient(135deg,#10091c,#1b0d2b,#0d0815)] px-3 pb-8 pt-[90px] font-sans text-[#eee] sm:px-5 sm:pt-[88px] md:pb-[60px] md:pt-[100px] lg:pt-[132px]">
        <article className="mx-auto flex w-full max-w-[900px] flex-1 flex-col rounded-[14px] border border-[rgba(212,175,55,0.45)] bg-[rgba(30,15,45,0.9)] p-4 shadow-[0_0_35px_rgba(120,60,180,0.25)] sm:rounded-[18px] sm:p-6 md:p-10">
          <h1 className="mb-5 text-center font-AbrilFatface text-[28px] leading-tight text-[#d4af37] [text-shadow:0_0_15px_rgba(212,175,55,0.35)] sm:text-[34px] md:text-[42px]">
            {data.title}
          </h1>

          {data.image_url && (
            <img
              src={data.image_url}
              alt={data.image_alt || data.title}
              className="mx-auto mb-6 block h-[220px] w-full max-w-[600px] rounded-[10px] border border-[rgba(212,175,55,0.5)] object-cover shadow-[0_10px_30px_rgba(0,0,0,0.5)] sm:h-[280px] md:h-[350px]"
            />
          )}

          <p className="mb-6 text-center font-PoiretOne text-[18px] leading-[1.6] text-[#d4af37] sm:text-[20px] md:text-[22px]">
            {data.summary}
          </p>

          <div className="mb-8 text-center font-AbrilFatface text-[28px] text-[#d4af37] sm:text-[32px]">
            ${Number(data.price).toLocaleString("es-CL")} {data.currency}
          </div>

          <section className="border-t border-[rgba(212,175,55,0.25)] pt-6 md:pt-[30px]">
            {lines.map(renderLine)}
          </section>

          <ServiceContact serviceName={data.title} />

          <Link
            to="/"
            state={{ scrollTo: "ofertas" }}
            className="mx-auto mt-8 inline-flex w-fit items-center justify-center rounded-[8px] border border-[rgba(212,175,55,0.5)] px-6 py-3 font-Newsreader text-[17px] tracking-[1px] text-[#d4af37] transition-all hover:bg-[rgba(212,175,55,0.08)] sm:px-8"
          >
            Volver a las ofertas
          </Link>
        </article>
      </div>
    </>
  );
};

export default OfferDetail;
