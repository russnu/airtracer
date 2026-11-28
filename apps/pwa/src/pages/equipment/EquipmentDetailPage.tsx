import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams, Link } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { assetsApi, qrApi } from "../../lib/api-client";
import {
  Button,
  Card,
  Badge,
  Spinner,
  PageHeader,
  Alert,
  EmptyState,
  BackButton,
} from "../../components/ui";
import { buttonClasses } from "../../components/ui/buttonClasses";
import type { Asset, ServiceRecord } from "../../types/api";
import {
  PiBarcodeBold,
  PiBuildingApartmentBold,
  PiCalendarPlusBold,
  PiCheckCircleBold,
  PiGaugeBold,
  PiPencilSimpleBold,
  PiPrinterBold,
  PiSnowflakeBold,
  PiSquaresFourBold,
} from "react-icons/pi";
import { DataIcon } from "../../components/ui/DataIcon";
import { ShareLinkActions } from "../../components/ShareLinkActions";
import { equipmentTypeLabel } from "../../lib/equipmentType";
import { QR_LEVEL, QR_MARGIN_MODULES } from "../../lib/qrLabel";
import { ServiceTimeline } from "../../components/service-records/ServiceTimeline";
import {
  serviceRecordState,
  serviceRecordStateBadgeVariant,
  serviceRecordStateLabel,
} from "../../components/service-records/serviceOutcome";

export function EquipmentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();

  const {
    data: asset,
    isLoading,
    error,
  } = useQuery<Asset>({
    queryKey: ["assets", id],
    queryFn: () => assetsApi.findOne(id!),
    enabled: !!id,
  });

  const generateQrMutation = useMutation({
    mutationFn: () => qrApi.createForAsset(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["assets", id] });
    },
  });

  const regenerateQrMutation = useMutation({
    mutationFn: () => qrApi.regenerate(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["assets", id] });
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: () => assetsApi.deactivate(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["assets", id] });
    },
  });

  if (isLoading) {
    return (
      <div className="flex justify-center p-8">
        <Spinner size="lg" />
      </div>
    );
  }

  if (error || !asset) {
    return (
      <div className="p-4">
        <Alert variant="error" title="Error">
          Failed to load equipment details.
        </Alert>
        <Link
          to="/equipment"
          className="mt-4 inline-block text-accent-600 hover:underline"
        >
          &larr; Back to Equipments
        </Link>
      </div>
    );
  }

  const handleDeactivate = () => {
    if (
      window.confirm(
        "Are you sure you want to deactivate this equipment? Deactivated equipment cannot receive new service records.",
      )
    ) {
      deactivateMutation.mutate();
    }
  };

  const isQrActive = asset.qrCode?.isActive ?? false;

  return (
    <div className="space-y-6">
      <div className="mb-4">
        <Link
          to="/equipment"
          className="text-primary-500 hover:text-primary-800 text-sm font-medium transition-colors flex items-center gap-2"
        >
          <BackButton fallback="/equipment" label="Back to equipment" />
          Back to Equipments
        </Link>
      </div>

      <PageHeader
        title={`${asset.brand} ${asset.model}`}
        action={
          <div className="flex space-x-2">
            <Link to={`/equipment/${asset.id}/edit`}>
              <Button
                variant="outline"
                icon={<PiPencilSimpleBold className="w-4 h-4" />}
              >
                Edit
              </Button>
            </Link>
            {asset.isActive ? (
              <Button
                variant="danger"
                onClick={handleDeactivate}
                isLoading={deactivateMutation.isPending}
              >
                Deactivate
              </Button>
            ) : (
              <Badge variant="neutral">Deactivated</Badge>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-2 space-y-6">
          <Card className="p-6">
            <h2 className="text-xl font-bold mb-4 text-brand-tertiary">
              Equipment Details
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex items-center gap-2 border-b border-primary-200 pb-2 w-full">
                <span>
                  <DataIcon icon={PiCheckCircleBold} />
                </span>
                <div>
                  <p className="text-xs font-medium text-primary-500 uppercase tracking-wider">
                    Status
                  </p>
                  <Badge variant={asset.isActive ? "success" : "neutral"}>
                    {asset.isActive ? "Active" : "Inactive"}
                  </Badge>
                </div>
              </div>
              <div className="flex items-center gap-2 border-b border-primary-200 pb-2 w-full">
                <span>
                  <DataIcon icon={PiSquaresFourBold} />
                </span>
                <div>
                  <p className="text-xs font-medium text-primary-500 uppercase tracking-wider">
                    Equipment Type
                  </p>
                  <p className="font-semibold text-primary-900 ">
                    {equipmentTypeLabel(asset.equipmentType)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 border-b border-primary-200 pb-2 w-full">
                <span>
                  <DataIcon icon={PiBarcodeBold} />
                </span>
                <div>
                  <p className="text-xs font-medium text-primary-500 uppercase tracking-wider">
                    Serial Number
                  </p>
                  <p className="font-semibold text-primary-900">
                    {asset.serialNumber || "N/A"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 border-b border-primary-200 pb-2 w-full">
                <span>
                  <DataIcon icon={PiBuildingApartmentBold} />
                </span>
                <div>
                  <p className="text-xs font-medium text-primary-500 uppercase tracking-wider">
                    Location
                  </p>
                  <p className="font-semibold text-primary-900">
                    {asset.location || "N/A"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 border-b border-primary-200 pb-2 w-full">
                <span>
                  <DataIcon icon={PiGaugeBold} />
                </span>
                <div>
                  <p className="text-xs font-medium text-primary-500 uppercase tracking-wider">
                    Capacity
                  </p>
                  <p className="font-semibold text-primary-900">
                    {asset.capacity
                      ? `${asset.capacity} ${asset.capacityUnit || ""}`
                      : "N/A"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 border-b border-primary-200 pb-2 w-full">
                <span>
                  <DataIcon icon={PiSnowflakeBold} />
                </span>
                <div>
                  <p className="text-xs font-medium text-primary-500 uppercase tracking-wider">
                    Refrigerant
                  </p>
                  <p className="font-semibold text-primary-900">
                    {asset.refrigerant || "N/A"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 border-b border-primary-200 pb-2 w-full">
                <span>
                  <DataIcon icon={PiCalendarPlusBold} />
                </span>
                <div>
                  <p className="text-xs font-medium text-primary-500 uppercase tracking-wider">
                    Installation Date
                  </p>
                  <p className="font-semibold text-primary-900 tracking-tighter">
                    {asset.installationDate
                      ? new Date(asset.installationDate).toLocaleDateString(undefined, {
                          year: "numeric",
                          month: "long",
                          day: "numeric",
                        })
                      : "N/A"}
                  </p>
                </div>
              </div>
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="text-xl font-bold mb-4 text-brand-tertiary">
              Service History
            </h2>
            <ServiceTimeline
              records={asset.serviceRecords ?? []}
              getState={(record: ServiceRecord) => serviceRecordState(record)}
              emptyState={
                <EmptyState
                  title="No service records"
                  description="This equipment has not been serviced yet."
                />
              }
              renderRecord={(record: ServiceRecord) => (
                <Link
                  to={`/service-records/${record.id}`}
                  className="block group"
                >
                  <div className="border border-primary-200 rounded-lg p-4 hover:border-accent-500 transition-colors">
                    <div className="flex flex-wrap justify-between items-start gap-2">
                      <p className="font-semibold text-primary-900 group-hover:text-accent-600 transition-colors wrap-break-word">
                        {record.serviceType}
                      </p>
                      <Badge
                        variant={serviceRecordStateBadgeVariant(
                          serviceRecordState(record),
                        )}
                        className="shrink-0"
                      >
                        {serviceRecordStateLabel(serviceRecordState(record))}
                      </Badge>
                    </div>
                    {record.description && (
                      <p className="text-sm text-primary-600 line-clamp-2 mt-2">
                        {record.description}
                      </p>
                    )}
                  </div>
                </Link>
              )}
            />
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-6">
            <h2 className="text-xl font-bold mb-4 text-brand-tertiary">
              QR Tag
            </h2>
            <div className="flex flex-col items-center text-center">
              {asset.qrCode ? (
                <>
                  <Badge
                    variant={isQrActive ? "success" : "neutral"}
                    className="mb-3"
                  >
                    {isQrActive ? "QR active" : "QR inactive"}
                  </Badge>
                  <div
                    className={`bg-white p-2 border border-primary-200 rounded-xl mb-4 ${isQrActive ? "" : "opacity-40"}`}
                  >
                    <QRCodeSVG
                      value={asset.qrCode.url}
                      size={166}
                      level={QR_LEVEL}
                      marginSize={QR_MARGIN_MODULES}
                      title={`QR code for ${asset.brand} ${asset.model}`}
                    />
                  </div>
                  {!isQrActive && (
                    <Alert variant="warning" className="mb-4 w-full text-left">
                      This QR code is inactive, so scanning it shows no
                      passport. Printing and sharing are turned off.
                    </Alert>
                  )}
                  <p className="text-sm text-primary-600 mb-2">
                    Token:{" "}
                    <span className="font-mono text-xs font-semibold break-all">
                      {asset.qrCode.token}
                    </span>
                  </p>
                  <p className="text-sm text-primary-600 mb-4">
                    Scan this QR code to quickly access equipment details and
                    service history.
                  </p>
                  <div className="w-full space-y-2">
                    {isQrActive ? (
                      <Link
                        to={`/equipment/${asset.id}/label`}
                        className={buttonClasses("primary", "md", "w-full")}
                      >
                        <PiPrinterBold className="w-4 h-4" />
                        Print label
                      </Link>
                    ) : (
                      <Button
                        className="w-full"
                        disabled
                        icon={<PiPrinterBold className="w-4 h-4" />}
                      >
                        Print label
                      </Button>
                    )}
                    <ShareLinkActions
                      url={asset.qrCode.url}
                      title={`${asset.brand} ${asset.model} — AirTracer passport`}
                      disabled={!isQrActive}
                      fullWidth
                    />
                    {/* Same tab, so Back returns to this page. */}
                    <Link
                      to={`/qr/${asset.qrCode.token}`}
                      className={buttonClasses("outline", "md", "w-full")}
                    >
                      View Public Passport
                    </Link>
                    <Button
                      variant="ghost"
                      className="w-full text-xs"
                      isLoading={regenerateQrMutation.isPending}
                      onClick={() => {
                        if (
                          window.confirm(
                            "Regenerating will invalidate the previous QR code. Continue?",
                          )
                        ) {
                          regenerateQrMutation.mutate();
                        }
                      }}
                    >
                      Regenerate QR Code
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <div className="w-32 h-32 bg-primary-100 border-2 border-dashed border-primary-300 rounded-xl flex items-center justify-center mb-4">
                    <span className="text-primary-400">No QR Code</span>
                  </div>
                  <p className="text-sm text-primary-600 mb-4">
                    Generate a QR code to easily track and access this
                    equipment's information.
                  </p>
                  <Button
                    onClick={() => generateQrMutation.mutate()}
                    isLoading={generateQrMutation.isPending}
                    className="w-full"
                  >
                    Generate QR Code
                  </Button>
                </>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
