export default function ScanLoader() {
  return (
    <div className="scan-loader" aria-hidden="true">
      <span className="scan-loader__ring scan-loader__ring--outer" />
      <span className="scan-loader__ring scan-loader__ring--inner" />
      <span className="scan-loader__sweep" />
      <span className="scan-loader__dot scan-loader__dot--acs" />
      <span className="scan-loader__dot scan-loader__dot--kd" />
      <span className="scan-loader__dot scan-loader__dot--kast" />
      <span className="scan-loader__core" />
    </div>
  );
}
