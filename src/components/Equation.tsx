import katex from 'katex';
import 'katex/dist/katex.min.css';
import { memo } from 'react';

function MathLine({ tex }: { tex: string }) {
  const html = katex.renderToString(tex, { displayMode: true, output: 'htmlAndMathml', trust: false });
  return <div className="tex-line" dangerouslySetInnerHTML={{ __html: html }} />;
}

export default memo(function Equation({
  formula,
  values,
  result,
}: {
  formula: string;
  values?: string;
  result?: string;
}) {
  return (
    <div className="equation">
      <div className="derivation">
        <MathLine tex={formula} />
        {values && (
          <div className="substitution">
            <MathLine tex={values} />
          </div>
        )}
      </div>
      {result && (
        <div className="eq-result">
          <MathLine tex={result} />
        </div>
      )}
    </div>
  );
});
